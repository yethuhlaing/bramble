import { generationEvent } from "@bramble/db/schema/generation";
import {
    page,
    scenario,
    skeletonVersion,
    story,
} from "@bramble/db/schema/story";
import type { StepRunner } from "@bramble/jobs";
import { HOUSE_STYLE, type Skeleton } from "@bramble/story";
import { and, asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { illustratePage } from "../jobs/illustrateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * S8: scene art per Page and the Cover, one step per Page. One test per
 * acceptance criterion, at the seams a Guardian (tRPC caller) and S9 (the
 * exported `illustratePage`) observe.
 *
 * The fake `ai` cannot verify likeness; these tests prove the plumbing —
 * every image call carries the Character Sheet reference and the House
 * Style — and a manual review gate on real output owns the likeness bar.
 */

const bands = (guidance: string) =>
    Object.fromEntries(
        ["2-4", "5-7", "8-10"].map((band) => [band, [{ id: "v1", guidance }]]),
    ) as Skeleton["beats"][number]["variants"];

const SKELETON: Skeleton = {
    kind: "short",
    beats: [
        {
            id: "opening",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} wakes up. {{slot:narration}}"),
        },
        {
            id: "worry",
            requiredVariables: ["childName", "worry"],
            variants: bands(
                "{{childName}} worries about {{worry}}. {{slot:narration}}",
            ),
        },
        {
            id: "comfort",
            requiredVariables: ["childName"],
            variants: bands(
                "{{childName}} breathes deeply. {{slot:narration}}",
            ),
        },
        {
            id: "try",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} tries. {{slot:narration}}"),
        },
        {
            id: "succeed",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} manages it. {{slot:narration}}"),
        },
        {
            id: "close",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} sleeps. {{slot:narration}}"),
        },
    ],
};

const INTAKE_QUESTIONS = [
    { key: "worry", label: "What is the worry?", type: "text", required: true },
    {
        key: "firstDay",
        label: "When is the first day?",
        type: "date",
        required: false,
    },
    {
        key: "excited",
        label: "Is there any excitement too?",
        type: "boolean",
        required: false,
    },
];

const PROFILE = {
    name: "Ayla",
    ageBand: "5-7",
    readingLevel: "early_reader",
    pronouns: "she/her",
    familyStructure: "single_parent",
    appearance: {
        skinTone: "light brown",
        hairColour: "black",
        hairTexture: "curly",
        hairLength: "short",
        eyeColour: "brown",
        glasses: false,
        freckles: false,
        wheelchair: false,
        hearingAid: false,
        prosthetic: false,
        birthmark: false,
        feedingTube: false,
    },
    worldDetails: {},
} as const;

const CONCURRENCY = 2;
const SCENARIO_TITLE = "A new school";

describe("story illustration and Cover (S8)", () => {
    let h: AuthedHarness;
    let scenarioId: string;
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

        scenarioId = crypto.randomUUID();
        await h.db.insert(scenario).values({
            id: scenarioId,
            slug: `new-school-${scenarioId}`,
            category: "life_change",
            title: SCENARIO_TITLE,
            blurb: "Starting somewhere new",
            ageBands: ["2-4", "5-7", "8-10"],
            intakeQuestions: INTAKE_QUESTIONS,
            liveAt: new Date(),
        });
        await h.db.insert(skeletonVersion).values({
            id: crypto.randomUUID(),
            scenarioId,
            kind: "short",
            version: 1,
            content: SKELETON,
            status: "live",
        });
    });

    afterEach(() => h.reset());

    const ALLOW = { allowed: true, reason: null };
    const WORRY = "the first day at a new school";

    // S6 back matter: controlled outputs so the gate stubs can key on them.
    const TITLE = "Ayla and the Brand-New School";
    const DEDICATION = "For Ayla, who is braver than she knows.";

    /**
     * One moderation allow per S14 gate call plus a controlled narration,
     * and (S6) the title/dedication and Parent Letter calls with their
     * moderations.
     */
    function stubSafeGeneration() {
        h.ai.stubText(WORRY, ALLOW);
        h.ai.stubText("the title and the dedication", {
            title: TITLE,
            dedication: DEDICATION,
        });
        h.ai.stubText(TITLE, ALLOW);
        h.ai.stubText("Parent Letter", {
            whatItDoes: "This Story helps Ayla rehearse a big change safely.",
            howToUse: "Read it together at bedtime.",
            promptOne: "What was Ayla most worried about?",
            promptTwo: "What helped Ayla feel braver?",
            promptThree: "What would you pack for your own first day?",
        });
        h.ai.stubText("This Story helps", ALLOW);
        const narrations: Array<[string, string]> = [
            ["wakes up. {{slot:", "SAFE-PAGE-OPENING"],
            [`worries about ${WORRY}. {{slot:`, "SAFE-PAGE-WORRY"],
            ["breathes deeply. {{slot:", "SAFE-PAGE-COMFORT"],
            ["tries. {{slot:", "SAFE-PAGE-TRY"],
            ["manages it. {{slot:", "SAFE-PAGE-SUCCEED"],
            ["sleeps. {{slot:", "SAFE-PAGE-CLOSE"],
        ];
        for (const [fragment, narration] of narrations) {
            h.ai.stubText(fragment, { narration });
            h.ai.stubText(narration, ALLOW);
        }
    }

    /** A Child with a Character Sheet and a draft Story, ready to generate. */
    async function createStoryFixture() {
        const child = await h.caller.child.create(PROFILE);
        const sheet = await h.caller.characterSheet.generate({
            childId: child.id,
        });
        const draft = await h.caller.story.start({
            childId: child.id,
            scenarioId,
            kind: "short",
            intakeAnswers: { worry: WORRY },
        });
        return { child, sheet, draft };
    }

    async function generate(childId: string, storyId: string) {
        stubSafeGeneration();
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
        expect(bulk).toHaveLength(SKELETON.beats.length + 1);
        for (const call of bulk) {
            expect(call.referenceImageUrls).toEqual([sheet.imageUrl]);
            expect(call.lora).toEqual(HOUSE_STYLE);
        }

        const audited = await h.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.childId, child.id));
        const kinds = audited.map((e) => e.kind);
        expect(kinds.filter((k) => k === "illustration")).toHaveLength(
            SKELETON.beats.length,
        );
        expect(kinds.filter((k) => k === "cover")).toHaveLength(1);
    });

    it("fans out one step per Page illustration within the concurrency ceiling", async () => {
        const { child, draft } = await createStoryFixture();
        inFlight = 0;
        maxInFlight = 0;
        await generate(child.id, draft.id);

        for (let n = 1; n <= SKELETON.beats.length; n += 1) {
            expect(h.jobs.steps).toContain(`illustration-${n}`);
        }
        expect(h.jobs.steps).toContain("cover");
        expect(maxInFlight).toBeLessThanOrEqual(CONCURRENCY);
    });

    it("retries one Page's illustration independently: one failure neither discards finished art nor restarts the Book", async () => {
        const { child, draft } = await createStoryFixture();
        // Pages 1 and 2 (the first wave) finish; page 3's illustration fails.
        h.ai.failNext(
            "Scene illustration for Page 3",
            "server_error",
            "provider unavailable",
        );
        const after = await generate(child.id, draft.id);
        expect(after.status).toBe("failed");

        const rows = await pageRows(draft.id);
        expect(rows).toHaveLength(SKELETON.beats.length);
        expect(rows[0]?.artKey).toBeTruthy();
        expect(rows[1]?.artKey).toBeTruthy();
        expect(rows[2]?.artKey).toBeNull();
        const firstPageKey = rows[0]?.artKey;

        // The S9 entry point: re-illustrate exactly one Page.
        const retried = await illustratePage(
            services(),
            { storyId: draft.id, pageNumber: 3 },
            { requestId: "retry-request" },
        );
        const rowsAfter = await pageRows(draft.id);
        expect(rowsAfter[2]?.artKey).toBe(retried.artKey);
        // The rest of the Book is untouched: same art, same text.
        expect(rowsAfter[0]?.artKey).toBe(firstPageKey);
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
        await h.db
            .update(page)
            .set({ text: "Ayla smiles bravely at the gate. SAFE-PAGE-WORRY" })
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

    it("produces a Cover carrying the title and the Hero art", async () => {
        const { child, sheet, draft } = await createStoryFixture();
        const after = await generate(child.id, draft.id);

        expect(after.coverKey).toBeTruthy();
        const cover = h.ai.imageCalls.find((c) => c.prompt.includes("Cover"));
        expect(cover).toBeTruthy();
        // The Cover carries the Story's generated title (S6), not the
        // Scenario's; the Scenario title is only the fallback for a Story
        // without one.
        expect(cover?.prompt).toContain(TITLE);
        expect(cover?.referenceImageUrls).toEqual([sheet.imageUrl]);
    });
});
