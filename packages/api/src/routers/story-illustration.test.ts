import { DEFAULT_REGISTRY } from "@bramble/ai";
import { generationEvent } from "@bramble/db/schema/generation";
import { page, story } from "@bramble/db/schema/story";
import type { StepRunner } from "@bramble/jobs";
import { and, asc, eq } from "drizzle-orm";
import { FORMATS, IMAGE_SIZE_BY_FORMAT } from "@bramble/story";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { illustratePage } from "../jobs/illustrateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    pageTextOf,
    sceneNoteOf,
    startComposedStory,
    STORY_BRIEF,
    STORY_ARC,
    STORY_BACK_MATTER,
    STORY_COVER_SCENE_NOTE,
    STORY_PAGES,
    stubSafeStory,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * S8: scene art per Page and the Cover, one step per Page. One test per
 * acceptance criterion, at the seams a Guardian (tRPC caller) and S9 (the
 * exported `illustratePage`) observe.
 *
 * The fake `ai` cannot verify likeness; these tests prove the plumbing —
 * every image call carries the Character Sheet reference and the House
 * Style — and a manual review gate on real output owns the likeness bar.
 */

/** How many Page steps the job may have in flight at once. */
const CONCURRENCY = 2;

describe("story illustration and Cover (S8)", () => {
    let h: AuthedHarness;
    let inFlight = 0;
    let maxInFlight = 0;

    /** Counts steps in flight at once, to observe the fan-out ceiling. */
    function trackingStep(step: StepRunner): StepRunner {
        return {
            run: (id, handler) =>
                step.run(id, async () => {
                    inFlight += 1;
                    maxInFlight = Math.max(maxInFlight, inFlight);
                    try {
                        return await handler();
                    } finally {
                        inFlight -= 1;
                    }
                }),
        };
    }

    const services = () => ({
        db: h.db,
        ai: h.context.ai,
        cache: h.context.cache,
        storage: h.context.storage,
    });

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: {
                "story/generate": (payload, step) =>
                    runGenerateStory(
                        services(),
                        payload,
                        trackingStep(step),
                        CONCURRENCY,
                    ),
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    afterEach(() => h.reset());

    const TITLE = STORY_BACK_MATTER.title;

    async function createStoryFixture() {
        const child = await h.caller.child.create(STORY_PROFILE);
        const sheet = await h.caller.characterSheet.generate({
            childId: child.id,
        });
        const draft = await h.caller.story.start(startComposedStory(child.id));
        return { child, sheet, draft };
    }

    async function generate(childId: string, storyId: string) {
        stubSafeStory(h);
        await h.caller.story.generate({ childId, storyId });
        return h.caller.story.get({ childId, storyId });
    }

    async function pageRows(storyId: string) {
        return h.db
            .select()
            .from(page)
            .where(eq(page.storyId, storyId))
            .orderBy(asc(page.pageNumber));
    }

    it("draws every Page from the Character Sheet reference with the House Style, and audits each generation", async () => {
        const { child, sheet, draft } = await createStoryFixture();
        const after = await generate(child.id, draft.id);
        expect(after.status).toBe("ready_for_review");

        const bulk = h.ai.imageCalls.filter((c) => c.role === "image.bulk");
        // 6 Page illustrations + 1 Cover, all anchored to the same Hero.
        expect(bulk).toHaveLength(STORY_ARC.beats.length + 1);
        for (const call of bulk) {
            expect(call.referenceImageUrls).toEqual([sheet.imageUrl]);
            expect(call).not.toHaveProperty("lora");
        }

        const audited = await h.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.childId, child.id));
        const kinds = audited.map((e) => e.kind);
        expect(kinds.filter((k) => k === "illustration")).toHaveLength(
            STORY_ARC.beats.length,
        );
        expect(kinds.filter((k) => k === "cover")).toHaveLength(1);
    });

    it("draws every Page and the Cover with the bound page-art model, at each Format's size (SM1)", async () => {
        for (const format of FORMATS) {
            h.ai.reset();
            const child = await h.caller.child.create(STORY_PROFILE);
            await h.caller.characterSheet.generate({ childId: child.id });
            const draft = await h.caller.story.start({
                ...startComposedStory(child.id),
                brief: { ...STORY_BRIEF, settings: { format } },
            });
            await generate(child.id, draft.id);

            const bulk = h.ai.imageCalls.filter((c) => c.role === "image.bulk");
            expect(bulk).toHaveLength(STORY_ARC.beats.length + 1);
            for (const call of bulk) {
                // Whatever `roles.ts` binds, with no other change needed.
                expect(call.model).toBe(
                    DEFAULT_REGISTRY.image["image.bulk"].model,
                );
                expect(call.size).toEqual(IMAGE_SIZE_BY_FORMAT[format]);
            }
        }
    });

    it("fans out one step per Page illustration within the concurrency ceiling", async () => {
        const { child, draft } = await createStoryFixture();
        inFlight = 0;
        maxInFlight = 0;
        await generate(child.id, draft.id);

        for (let n = 1; n <= STORY_ARC.beats.length; n += 1) {
            expect(h.jobs.steps).toContain(`illustration-${n}`);
        }
        expect(h.jobs.steps).toContain("cover");
        // Text and image calls answer to separate ceilings (ADR 0012's
        // pipeline), so one number given for both allows twice it overall.
        expect(maxInFlight).toBeLessThanOrEqual(CONCURRENCY * 2);
    });

    it("retries one Page's illustration independently: one failure neither discards finished art nor restarts the Book", async () => {
        const { child, draft } = await createStoryFixture();
        // Page 3's illustration fails; every other unit either lands or
        // never starts, and nothing already made is thrown away.
        h.ai.failNext(
            "This is page 3 of 6, framed as",
            "server_error",
            "provider unavailable",
        );
        const after = await generate(child.id, draft.id);
        expect(after.status).toBe("failed");

        const rows = await pageRows(draft.id);
        expect(rows).toHaveLength(STORY_ARC.beats.length);
        expect(rows[2]?.artKey).toBeNull();
        const drawn = rows.filter((r) => r.artKey !== null);
        expect(drawn.length).toBeGreaterThan(0);
        const firstDrawn = drawn[0]!;
        const firstPageKey = firstDrawn.artKey;

        // The S9 entry point: re-illustrate exactly one Page.
        const retried = await illustratePage(
            services(),
            { storyId: draft.id, pageNumber: 3 },
            { requestId: "retry-request" },
        );
        const rowsAfter = await pageRows(draft.id);
        expect(rowsAfter[2]?.artKey).toBe(retried.artKey);
        // The rest of the Book is untouched: same art, same text.
        expect(
            rowsAfter.find((r) => r.pageNumber === firstDrawn.pageNumber)
                ?.artKey,
        ).toBe(firstPageKey);
        expect(rowsAfter.map((r) => r.text)).toEqual(rows.map((r) => r.text));
    });

    it("persists art by storage key in the private bucket, read through signed URLs", async () => {
        const { child, draft } = await createStoryFixture();
        const after = await generate(child.id, draft.id);

        const privateKeys = h.storage.keys("private");
        for (const row of after.pages) {
            expect(row.artKey).toBeTruthy();
            expect(row.artKey).not.toMatch(/^https?:/);
            expect(privateKeys).toContain(row.artKey);
            expect(row.artUrl).toMatch(
                /^https:\/\/signed\.test\.invalid\/private\//,
            );
        }
        expect(after.coverKey).toBeTruthy();
        expect(privateKeys).toContain(after.coverKey);
        expect(after.coverUrl).toMatch(
            /^https:\/\/signed\.test\.invalid\/private\//,
        );
    });

    it("regeneration writes a new key and never overwrites the old object", async () => {
        const { child, draft } = await createStoryFixture();
        await generate(child.id, draft.id);

        const [before] = await h.db
            .select()
            .from(page)
            .where(and(eq(page.storyId, draft.id), eq(page.pageNumber, 2)))
            .limit(1);
        const oldKey = before?.artKey;
        expect(oldKey).toBeTruthy();

        // A changed Page reads differently, so the scene art is redrawn.
        // An edit clears the Scene Note (as `updatePageText` does), and the
        // next illustration writes a fresh one from the new words.
        await h.db
            .update(page)
            .set({
                text: "Ayla smiles bravely at the gate. " + pageTextOf("worry"),
                sceneNote: null,
            })
            .where(eq(page.id, before!.id));
        const regenerated = await illustratePage(
            services(),
            { storyId: draft.id, pageNumber: 2 },
            { requestId: "regenerate-request" },
        );

        expect(regenerated.artKey).not.toBe(oldKey);
        const keys = h.storage.keys("private");
        expect(keys).toContain(regenerated.artKey);
        expect(keys).toContain(oldKey);

        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, draft.id))
            .limit(1);
        expect(row).toBeTruthy();
    });

    it("produces a Cover from its Scene Note and the Hero art, with no title lettered in (ADR 0012)", async () => {
        const { child, sheet, draft } = await createStoryFixture();
        const after = await generate(child.id, draft.id);

        expect(after.coverKey).toBeTruthy();
        const cover = h.ai.imageCalls.find((c) =>
            c.prompt.includes("cover of the book"),
        );
        expect(cover).toBeTruthy();
        // The title is set over the Cover's Text Well by the reader and the
        // Editions, never painted: a title edit must not need a redraw, and
        // a painted title is where gibberish lettering comes from.
        expect(cover?.prompt).not.toContain(TITLE);
        expect(cover?.prompt).toContain(STORY_COVER_SCENE_NOTE);
        expect(cover?.prompt).toContain("no letters");
        expect(cover?.referenceImageUrls).toEqual([sheet.imageUrl]);
    });

    it("hands the illustrator the Scene Note, never the page's words (ADR 0012)", async () => {
        const { child, draft } = await createStoryFixture();
        await generate(child.id, draft.id);

        const pageCalls = h.ai.imageCalls.filter((c) =>
            c.prompt.includes("framed as"),
        );
        expect(pageCalls).toHaveLength(STORY_ARC.beats.length);
        for (const [beatId, text] of STORY_PAGES) {
            const call = pageCalls.find((c) =>
                c.prompt.includes(sceneNoteOf(beatId)),
            );
            expect(call).toBeTruthy();
            expect(call?.prompt).not.toContain(text);
        }
        const rows = await pageRows(draft.id);
        expect(rows.map((r) => r.sceneNote)).toEqual(
            STORY_ARC.beats.map((b) => sceneNoteOf(b.id)),
        );
    });
});
