import { DEFAULT_REGISTRY } from "@bramble/ai";
import { page, story, type StoryStatus } from "@bramble/db/schema/story";
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    startComposedStory,
    stubSafeStory,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * S9: single-Page illustration retry. One test per acceptance criterion, at
 * the seam a Guardian uses: `story.retryPageIllustration` through the tRPC
 * caller, observed on the Page rows, the storage keys and the Story row.
 */

describe("single-Page illustration retry (S9)", () => {
    let h: AuthedHarness;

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
                    runGenerateStory(services(), payload, step, 2),
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    afterEach(() => h.reset());

    /** A generated Story in ready_for_review, with every Page illustrated. */
    async function readyStoryFixture() {
        const child = await h.caller.child.create(STORY_PROFILE);
        await h.caller.characterSheet.generate({ childId: child.id });
        const draft = await h.caller.story.start(startComposedStory(child.id));
        stubSafeStory(h);
        await h.caller.story.generate({ childId: child.id, storyId: draft.id });
        const after = await h.caller.story.get({
            childId: child.id,
            storyId: draft.id,
        });
        expect(after.status).toBe("ready_for_review");
        return { child, storyId: draft.id };
    }

    async function pageRows(storyId: string) {
        return h.db
            .select()
            .from(page)
            .where(eq(page.storyId, storyId))
            .orderBy(asc(page.pageNumber));
    }

    it("regenerates one Page's image and leaves every other Page untouched, including edited text", async () => {
        const { child, storyId } = await readyStoryFixture();
        const before = await pageRows(storyId);

        // A Guardian-edited Page elsewhere in the Book must survive intact.
        const editedText = "Ayla grins at the gate. Her tummy is tight";
        await h.db
            .update(page)
            .set({ text: editedText })
            .where(eq(page.id, before[1]!.id));

        const drawnBefore = h.ai.imageCalls.length;
        await h.caller.story.retryPageIllustration({
            childId: child.id,
            storyId,
            pageNumber: 4,
        });
        // Redrawn by the same page-art model the Book was drawn with (SM1).
        const redrawn = h.ai.imageCalls.slice(drawnBefore);
        expect(redrawn).toHaveLength(1);
        expect(redrawn[0]!.model).toBe(
            DEFAULT_REGISTRY.image["image.bulk"].model,
        );

        const after = await pageRows(storyId);
        expect(after[3]?.artKey).not.toBe(before[3]?.artKey);
        for (const i of [0, 1, 2, 4, 5]) {
            expect(after[i]?.artKey).toBe(before[i]?.artKey);
        }
        expect(after[1]?.text).toBe(editedText);
        for (const i of [0, 2, 3, 4, 5]) {
            expect(after[i]?.text).toBe(before[i]?.text);
        }
    });

    it("writes the new image under a new storage key without overwriting the old one", async () => {
        const { child, storyId } = await readyStoryFixture();
        const [before] = (await pageRows(storyId)).filter(
            (r) => r.pageNumber === 2,
        );
        const oldKey = before?.artKey;
        expect(oldKey).toBeTruthy();

        const result = await h.caller.story.retryPageIllustration({
            childId: child.id,
            storyId,
            pageNumber: 2,
        });

        expect(result.artKey).not.toBe(oldKey);
        const keys = h.storage.keys("private");
        expect(keys).toContain(result.artKey);
        expect(keys).toContain(oldKey);
    });

    it("counts every retry on the Story", async () => {
        const { child, storyId } = await readyStoryFixture();

        await h.caller.story.retryPageIllustration({
            childId: child.id,
            storyId,
            pageNumber: 1,
        });
        await h.caller.story.retryPageIllustration({
            childId: child.id,
            storyId,
            pageNumber: 3,
        });

        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId))
            .limit(1);
        expect(row?.illustrationRetryCount).toBe(2);
    });

    it("refuses once the Story has left ready_for_review (finalised into a Book, or any other state)", async () => {
        const { child, storyId } = await readyStoryFixture();

        // S10 will add post-review statuses; the gate must deny anything it
        // does not know, not just today's enum.
        await h.db
            .update(story)
            .set({ status: "finalized" as StoryStatus })
            .where(eq(story.id, storyId));

        await expect(
            h.caller.story.retryPageIllustration({
                childId: child.id,
                storyId,
                pageNumber: 1,
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });

        // And nothing was counted or regenerated by the refused call.
        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId))
            .limit(1);
        expect(row?.illustrationRetryCount).toBe(0);
    });
});
