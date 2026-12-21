import { book } from "@bramble/db/schema/book";
import { story } from "@bramble/db/schema/story";
import type { BookContent } from "@bramble/db/schema/book";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { RETRY_BUDGETS } from "../tier";
import {
    buy,
    createAuthedHarness,
    type AuthedHarness,
} from "../testing/fixtures";
import {
    ALLOW,
    pageTextOf,
    promptFor,
    startComposedStory,
    stubSafeStory,
    STORY_FULL_ARC,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * The free tier and paid (ADR 0004, SM12), at the one seam (the tRPC
 * caller). "Paid" is read from the Credit ledger: a Guardian is paid once a
 * purchase has been delivered through the payment entry point, which is
 * what `buy` does. Sign-up and test Credits are not purchases, so every
 * Guardian here starts free.
 */

describe("Free tier and paid, read from the ledger (SM12, ADR 0004)", () => {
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
        // Nothing bought: this Guardian is on the free tier.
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

    it("a full Book is gated by its price alone: a free-tier Guardian with the Credits starts one (SM10)", async () => {
        const { childId } = await startedStory("short");

        // Nothing bought: being free no longer stands between a
        // Guardian and a full Book. What it costs is charged at generate.
        const started = await h.caller.story.start(
            startComposedStory(childId, "full"),
        );
        expect(started.blueprint?.kind).toBe("full");
        expect(started.blueprint?.arc).toHaveLength(
            STORY_FULL_ARC.beats.length,
        );
    });

    describe("one Guardian at a time", () => {
        /** A Guardian of their own, since paid, once bought, stays paid. */
        async function newGuardian(credits?: number): Promise<AuthedHarness> {
            const guardian: AuthedHarness = await createAuthedHarness({
                credits,
                jobHandlers: {
                    "story/generate": (payload, step) =>
                        runGenerateStory(
                            {
                                db: guardian.db,
                                ai: guardian.context.ai,
                                cache: guardian.context.cache,
                                storage: guardian.context.storage,
                            },
                            payload,
                            step,
                            2,
                        ),
                },
            });
            return guardian;
        }

        /** A Short Story generated and in review, not yet finalised. */
        async function inReview(guardian: AuthedHarness) {
            const child = await guardian.caller.child.create({
                ...STORY_PROFILE,
            });
            await guardian.caller.characterSheet.generate({
                childId: child.id,
            });
            const started = await guardian.caller.story.start(
                startComposedStory(child.id, "short"),
            );
            stubSafeStory(guardian);
            await guardian.caller.story.generate({
                childId: child.id,
                storyId: started.id,
            });
            return { childId: child.id, storyId: started.id };
        }

        async function bookRow(guardian: AuthedHarness, bookId: string) {
            const [row] = await guardian.db
                .select()
                .from(book)
                .where(eq(book.id, bookId));
            return row!;
        }

        /**
         * Regenerates Page 1's text with the Story's counter already at
         * the free budget: allowed only on the paid budget.
         */
        async function regeneratePastFreeBudget(
            guardian: AuthedHarness,
            draft: { childId: string; storyId: string },
        ) {
            await guardian.db
                .update(story)
                .set({ textRetryCount: RETRY_BUDGETS.free })
                .where(eq(story.id, draft.storyId));
            const retried = "Ayla wakes again, and the room is still still.";
            guardian.ai.stubText(promptFor("opening"), { narration: retried });
            guardian.ai.stubText(retried, ALLOW);
            return guardian.caller.story.regeneratePageText({
                ...draft,
                pageNumber: 1,
            });
        }

        it("with only sign-up Credits, a Guardian's Book is watermarked and their retry budget is the free one", async () => {
            const guardian = await newGuardian(0);
            const draft = await inReview(guardian);
            // The sign-up grant paid for the Short Book; nothing was bought.
            expect(
                (await guardian.caller.account.summary()).credits.balance,
            ).toBe(0);

            await expect(
                regeneratePastFreeBudget(guardian, draft),
            ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });

            const frozen = await guardian.caller.story.finalise(draft);
            expect((await bookRow(guardian, frozen.id)).watermark).toBe(true);
            const reader = await guardian.caller.edition.web({
                childId: draft.childId,
                bookId: frozen.id,
            });
            expect(reader.watermark).toBe(true);
        });

        it("after a paid order, the next Book is clean and the retry budget is the paid one; a Book made before keeps its mark", async () => {
            const guardian = await newGuardian();
            const before = await inReview(guardian);
            const madeBefore = await guardian.caller.story.finalise(before);

            await buy(guardian);

            const after = await inReview(guardian);
            const regenerated = await regeneratePastFreeBudget(
                guardian,
                after,
            );
            expect(regenerated.text).toContain("Ayla wakes again");
            const madeAfter = await guardian.caller.story.finalise(after);
            expect((await bookRow(guardian, madeAfter.id)).watermark).toBe(
                false,
            );
            const clean = await guardian.caller.edition.web({
                childId: after.childId,
                bookId: madeAfter.id,
            });
            expect(clean.watermark).toBe(false);

            // Rendered again after the purchase, the earlier Book is
            // still marked (ADR 0002: a Book is immutable).
            await guardian.caller.edition.render({
                childId: before.childId,
                bookId: madeBefore.id,
                medium: "web",
            });
            const marked = await guardian.caller.edition.web({
                childId: before.childId,
                bookId: madeBefore.id,
            });
            expect(marked.watermark).toBe(true);
        });

        it("tier is resolved with the payment provider unreachable", async () => {
            const guardian = await newGuardian();
            await buy(guardian);
            guardian.payments.setUnreachable(true);

            const draft = await inReview(guardian);
            await regeneratePastFreeBudget(guardian, draft);
            const frozen = await guardian.caller.story.finalise(draft);
            expect((await bookRow(guardian, frozen.id)).watermark).toBe(false);
        });
    });
});
