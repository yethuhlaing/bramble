import { book } from "@bramble/db/schema/book";
import { story } from "@bramble/db/schema/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    promptFor,
    startComposedStory,
    stubSafeStory,
    STORY_BACK_MATTER,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * S10: preview, inline text edit, Page text regenerate with a retry budget,
 * and Finalise into an immutable Book (ADR 0002). One test per acceptance
 * criterion, at the one seam: the tRPC caller (the database is asserted on
 * directly for the Book's frozen content, per the harness contract).
 *
 * Art regeneration is S9's; here only the text half of "Page regenerate".
 */

describe("story preview, edit, regenerate and Finalise (S10)", () => {
    let h: AuthedHarness;

    const TITLE = STORY_BACK_MATTER.title;
    const DEDICATION = STORY_BACK_MATTER.dedication;

    /**
     * What one Page-text regeneration (S10) comes back with, and its
     * moderation allow. Keyed on the page's own prompt fragment — a composed
     * page's prompt carries the whole plan, so a plan line would match every
     * page rather than this one.
     */
    function stubWorryRegeneration(line: string) {
        h.ai.stubText(promptFor("worry"), { narration: line });
        h.ai.stubText(line, ALLOW);
    }

    async function createChild() {
        const view = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    async function startStory(childId: string) {
        return h.caller.story.start(startComposedStory(childId));
    }

    async function readyStory(childId: string) {
        const started = await startStory(childId);
        stubSafeStory(h);
        await h.caller.story.generate({ childId, storyId: started.id });
        const after = await h.caller.story.get({
            childId,
            storyId: started.id,
        });
        expect(after.status).toBe("ready_for_review");
        return after;
    }

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: {
                "story/generate": (payload, step) =>
                    runGenerateStory(
                        {
                            db: h.db,
                            ai: h.context.ai,
                            cache: h.context.cache,
                            storage: h.context.storage,
                        },
                        payload,
                        step,
                        2,
                    ),
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    it("only a previewed Story can be finalised: nothing reaches a Child before the Guardian has reviewed it", async () => {
        const child = await createChild();
        const draft = await startStory(child.id);
        // A Book only ever comes from an explicit Finalise of a Story the
        // Guardian can preview (ready_for_review); a draft has no Book path.
        await expect(
            h.caller.story.finalise({ childId: child.id, storyId: draft.id }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        const books = await h.db
            .select()
            .from(book)
            .where(eq(book.storyId, draft.id));
        expect(books).toHaveLength(0);
    });

    it("a Page text edit persists and survives regeneration of a different Page", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);

        const edited = await h.caller.story.updatePageText({
            childId: child.id,
            storyId: ready.id,
            pageNumber: 1,
            text: "Ayla wakes up with a smile today.",
        });
        expect(edited.text).toBe("Ayla wakes up with a smile today.");

        stubWorryRegeneration("A-FRESH-WORRY-LINE");
        await h.caller.story.regeneratePageText({
            childId: child.id,
            storyId: ready.id,
            pageNumber: 2,
        });

        const after = await h.caller.story.get({
            childId: child.id,
            storyId: ready.id,
        });
        expect(after.pages.find((p) => p.pageNumber === 1)?.text).toBe(
            "Ayla wakes up with a smile today.",
        );
        expect(after.pages.find((p) => p.pageNumber === 2)?.text).toContain(
            "A-FRESH-WORRY-LINE",
        );
    });

    it("Finalise freezes Page text, art, Cover and the pinned Skeleton and Profile Versions into a Book", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);

        const frozen = await h.caller.story.finalise({
            childId: child.id,
            storyId: ready.id,
        });
        expect(frozen.storyId).toBe(ready.id);
        expect(frozen.childId).toBe(child.id);
        expect(frozen.content).toMatchObject({
            title: TITLE,
            dedication: DEDICATION,
            skeletonVersionId: ready.skeletonVersionId,
            profileVersionId: ready.profileVersionId,
            coverKey: ready.coverKey,
        });
        expect(frozen.content.parentLetter?.conversationPrompts).toHaveLength(
            3,
        );
        expect(frozen.content.pages).toEqual(
            ready.pages.map((p) => ({
                pageNumber: p.pageNumber,
                text: p.text,
                artKey: p.artKey,
                // Where the words sit is part of what is frozen: the
                // Editions lay the page out from the Book alone.
                textPlacement: p.textPlacement,
            })),
        );
        for (const p of frozen.content.pages) {
            expect(p.artKey).toBeTruthy();
        }

        const [storyRow] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, ready.id));
        expect(storyRow?.status).toBe("finalised");
    });

    it("a Profile edit after Finalise does not change the Book (ADR 0002)", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);
        const frozen = await h.caller.story.finalise({
            childId: child.id,
            storyId: ready.id,
        });

        await h.caller.child.update({
            childId: child.id,
            name: "Zeynep",
            appearance: { ...STORY_PROFILE.appearance, hairColour: "red" },
        });

        const [after] = await h.db
            .select()
            .from(book)
            .where(eq(book.id, frozen.id));
        expect(after?.content).toEqual(frozen.content);
        expect(JSON.stringify(after?.content)).not.toContain("Zeynep");
    });

    it("a finalised Book cannot be edited or regenerated", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);
        await h.caller.story.finalise({ childId: child.id, storyId: ready.id });

        await expect(
            h.caller.story.updatePageText({
                childId: child.id,
                storyId: ready.id,
                pageNumber: 1,
                text: "Too late to change the words.",
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(
            h.caller.story.regeneratePageText({
                childId: child.id,
                storyId: ready.id,
                pageNumber: 1,
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(
            h.caller.story.updateTitleDedication({
                childId: child.id,
                storyId: ready.id,
                title: "A different title",
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(
            h.caller.story.finalise({ childId: child.id, storyId: ready.id }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("records retry counts on the Story and stops at the free tier's budget", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);

        // The free budget is 3 (S12 wires the real tier; paid is generous).
        for (let attempt = 1; attempt <= 3; attempt += 1) {
            stubWorryRegeneration(`REGEN-ATTEMPT-${attempt}`);
            await h.caller.story.regeneratePageText({
                childId: child.id,
                storyId: ready.id,
                pageNumber: 2,
            });
            const [row] = await h.db
                .select()
                .from(story)
                .where(eq(story.id, ready.id));
            expect(row?.textRetryCount).toBe(attempt);
        }

        stubWorryRegeneration("REGEN-OVER-BUDGET");
        await expect(
            h.caller.story.regeneratePageText({
                childId: child.id,
                storyId: ready.id,
                pageNumber: 2,
            }),
        ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    });
});
