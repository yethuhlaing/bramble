import { book } from "@bramble/db/schema/book";
import { story } from "@bramble/db/schema/story";
import type { BookContent } from "@bramble/db/schema/book";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    fullPageTextOf,
    pageTextOf,
    promptFor,
    startComposedStory,
    stubSafeStory,
    STORY_FULL_ARC,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * S12: free tier and one-off unlock (ADR 0004). One test per acceptance
 * criterion, at the one seam (the tRPC caller). Payment state lives in Polar
 * and is read through the `payments` interface on the context; the harness
 * fake stands in for Polar, so "paid" here is `setUnlocked` and "Polar down"
 * is `setUnreachable`.
 */

describe("Free tier and one-off unlock (S12, ADR 0004)", () => {
    let h: AuthedHarness;

    async function startedStory(kind: "short" | "full") {
        const child = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: child.id });
        const started = await h.caller.story.start(
            startComposedStory(child.id, kind),
        );
        return { childId: child.id, storyId: started.id, started };
    }

    async function finalisedBook(kind: "short" | "full") {
        const { childId, storyId } = await startedStory(kind);
        stubSafeStory(h);
        await h.caller.story.generate({ childId, storyId });
        const frozen = await h.caller.story.finalise({ childId, storyId });
        return { childId, storyId, book: frozen };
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

    it("a free-tier Guardian gets a complete six-Page watermarked Book — not a truncated full Book, and no card required", async () => {
        // No `setUnlocked` call anywhere: this Guardian has no payment state.
        const { childId, storyId, book: frozen } = await finalisedBook("short");

        // A composed Story pins no Skeleton version (ADR 0009): the Arc the
        // Guardian confirmed is frozen in the Blueprint instead, and its
        // kind is what makes this the Short Story.
        const [storyRow] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId));
        expect(storyRow?.skeletonVersionId).toBeNull();
        expect(storyRow?.blueprint?.kind).toBe("short");

        // Six Pages, a complete arc with its ending — never a long story cut
        // off at six (ADR 0004).
        const [bookRow] = await h.db
            .select()
            .from(book)
            .where(eq(book.id, frozen.id));
        const content = bookRow?.content as BookContent;
        expect(content.pages.map((p) => p.pageNumber)).toEqual([
            1, 2, 3, 4, 5, 6,
        ]);
        expect(content.pages[5]?.text).toContain(pageTextOf("close"));

        // Rendering a free-tier Book is watermarked, whatever was asked for.
        await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "web",
        });
        const reader = await h.caller.edition.web({
            childId,
            bookId: frozen.id,
        });
        expect(reader.watermark).toBe(true);
        expect(reader.pages).toHaveLength(6);
    });

    it("a full Book needs the paid tier: refused for free, allowed once Polar says paid — with no tier column written anywhere", async () => {
        const { childId } = await startedStory("short");

        await expect(
            h.caller.story.start(startComposedStory(childId, "full")),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });

        // The unlock flips in Polar (the fake here) and NOWHERE in our
        // database: the same call now passes with no row updated.
        h.payments.setUnlocked(h.userId);
        const started = await h.caller.story.start(
            startComposedStory(childId, "full"),
        );
        expect(started.blueprint?.kind).toBe("full");
        expect(started.blueprint?.arc).toHaveLength(
            STORY_FULL_ARC.beats.length,
        );
    });

    it("a paid Guardian's Book renders unwatermarked", async () => {
        h.payments.setUnlocked(h.userId);
        const { childId, book: frozen } = await finalisedBook("full");

        await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "web",
        });
        const reader = await h.caller.edition.web({
            childId,
            bookId: frozen.id,
        });
        expect(reader.watermark).toBe(false);
        expect(reader.pages).toHaveLength(STORY_FULL_ARC.beats.length);
        expect(reader.pages[0]?.text).toContain(fullPageTextOf("opening"));
    });

    it("the retry budget is the tier's, counted on the Story — and keeps enforcing when Polar is unreachable", async () => {
        h.payments.setUnlocked(h.userId);
        // A Story in review (generated, not finalised) can regenerate text.
        const { childId, storyId } = await startedStory("short");
        stubSafeStory(h);
        await h.caller.story.generate({ childId, storyId });

        // Past the free budget of 3, counted on the Story row itself.
        await h.db
            .update(story)
            .set({ textRetryCount: 3 })
            .where(eq(story.id, storyId));

        // A paid Guardian still has budget (25) where free would be refused.
        const retried = "Ayla wakes again, and the room is still still.";
        h.ai.stubText(promptFor("opening"), { narration: retried });
        h.ai.stubText(retried, ALLOW);
        const regenerated = await h.caller.story.regeneratePageText({
            childId,
            storyId,
            pageNumber: 1,
        });
        expect(regenerated.text).toContain(retried);
        const [afterPaid] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId));
        expect(afterPaid?.textRetryCount).toBe(4);

        // Polar goes down. Budget enforcement still works: the counter is on
        // the Story, and an unverifiable tier degrades to the free budget
        // rather than crashing or granting more retries.
        h.payments.setUnreachable(true);
        await expect(
            h.caller.story.regeneratePageText({
                childId,
                storyId,
                pageNumber: 1,
            }),
        ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    });
});
