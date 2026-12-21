import { creditLedger } from "@bramble/db/schema/credit";
import { story } from "@bramble/db/schema/story";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { balance, spend } from "../credits";
import { runGenerateStory } from "../jobs/generateStory";
import {
    confirmedFilm,
    createFilmChild,
    filmJobHandlers,
    makeFilm,
} from "../testing/film-fixture";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    promptFor,
    startComposedStory,
    stubSafeStory,
    STORY_ARC,
    STORY_BRIEF,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * A Book costs Credits (SM10), through the one seam: a new Account Holder
 * with the sign-up grant and nothing else, the Book charged when it starts
 * generating, refunded when it fails on Bramble's side, refused before any
 * work when the balance is short.
 */

type Options = { inline?: boolean };

describe("A Book costs Credits (SM10)", () => {
    let h: AuthedHarness;

    afterEach(() => h?.reset());

    /** A new Account Holder: 20 sign-up Credits and no more. */
    async function guardian({ inline = true }: Options = {}) {
        h = await createAuthedHarness({
            credits: 0,
            jobHandlers: inline
                ? {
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
                  }
                : {},
        });
    }

    async function startedBook(kind: "short" | "full" = "short") {
        const child = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: child.id });
        const started = await h.caller.story.start(
            startComposedStory(child.id, kind),
        );
        return { childId: child.id, storyId: started.id };
    }

    async function statusOf(storyId: string) {
        const [row] = await h.db
            .select({ status: story.status })
            .from(story)
            .where(eq(story.id, storyId));
        return row?.status;
    }

    async function ledgerOn(storyId: string) {
        return h.db
            .select()
            .from(creditLedger)
            .where(eq(creditLedger.subjectId, storyId));
    }

    it("charges a Short Book its 20 Credits as it starts generating, and names it in the history", async () => {
        await guardian({ inline: false });
        const { childId, storyId } = await startedBook();

        await h.caller.story.generate({ childId, storyId });

        expect(await statusOf(storyId)).toBe("generating");
        const { credits } = await h.caller.account.summary();
        expect(credits.balance).toBe(0);
        const spends = credits.history.filter((e) => e.kind === "spent");
        expect(spends).toHaveLength(1);
        expect(spends[0]).toMatchObject({
            credits: 20,
            subjectId: storyId,
            // In the Guardian's terms (SM13): the Book and whose it is.
            label: `Short Book for ${STORY_PROFILE.name}`,
        });
    });

    it("refuses a Full Book it cannot pay for, with the price, the balance and the shortfall, before any work", async () => {
        await guardian();
        const { childId, storyId } = await startedBook("full");
        h.reset();

        await expect(
            h.caller.story.generate({ childId, storyId }),
        ).rejects.toMatchObject({
            code: "PAYMENT_REQUIRED",
            message: expect.stringMatching(/40 Credits.*have 20.*20 short/),
        });

        expect(h.jobs.published).toHaveLength(0);
        expect(h.ai.textCalls).toHaveLength(0);
        expect(h.ai.imageCalls).toHaveLength(0);
        expect(await statusOf(storyId)).toBe("draft");
        expect(await balance(h.db, h.userId)).toBe(20);
    });

    it("commits the charge and the Story's start together, or neither", async () => {
        await guardian({ inline: false });
        const { storyId } = await startedBook();

        // The state change fails (a reference to nothing): the spend made
        // in the same transaction goes with it.
        await expect(
            spend(
                h.db,
                {
                    holderId: h.userId,
                    product: "short_book",
                    credits: 20,
                    subjectId: storyId,
                    key: `book:${storyId}:1`,
                },
                [
                    h.db
                        .update(story)
                        .set({
                            status: "generating",
                            profileVersionId: "no-such-version",
                        })
                        .where(eq(story.id, storyId)),
                ],
            ),
        ).rejects.toThrow();

        expect(await balance(h.db, h.userId)).toBe(20);
        expect(await statusOf(storyId)).toBe("draft");
        expect(await ledgerOn(storyId)).toHaveLength(0);
    });

    it("gives the Credits back when generation fails on Bramble's side, and charges again when it is started again", async () => {
        await guardian();
        const { childId, storyId } = await startedBook();
        stubSafeStory(h);
        h.ai.failNext(promptFor("worry"), "server_error", "model unavailable");

        await h.caller.story.generate({ childId, storyId });

        expect(await statusOf(storyId)).toBe("failed");
        const { credits } = await h.caller.account.summary();
        expect(credits.balance).toBe(20);
        expect(credits.history.map((e) => e.kind)).toEqual([
            "refunded",
            "spent",
            "granted",
        ]);

        // Starting it again is a new attempt, and a new charge.
        stubSafeStory(h);
        await h.caller.story.generate({ childId, storyId });
        expect(await statusOf(storyId)).toBe("ready_for_review");
        expect(await balance(h.db, h.userId)).toBe(0);
        expect((await ledgerOn(storyId)).map((row) => row.kind).sort()).toEqual(
            ["refund", "spend", "spend"],
        );
    });

    it("moves no Credits when the job's steps run again", async () => {
        await guardian();
        const { childId, storyId } = await startedBook();
        stubSafeStory(h);
        h.ai.failNext(promptFor("worry"), "server_error", "model unavailable");
        await h.caller.story.generate({ childId, storyId });
        const before = await ledgerOn(storyId);

        // The same event, run again from the top: it fails the same way
        // and gives back nothing more.
        h.ai.failNext(promptFor("worry"), "server_error", "model unavailable");
        await runGenerateStory(
            {
                db: h.db,
                ai: h.context.ai,
                cache: h.context.cache,
                storage: h.context.storage,
            },
            { storyId, requestId: "rerun" },
            { run: (_id, handler) => handler() },
            2,
        );

        expect(await ledgerOn(storyId)).toHaveLength(before.length);
        expect(await balance(h.db, h.userId)).toBe(20);
    });

    it("moves no Credits for a Page's text regenerated within the retry budget", async () => {
        await guardian();
        const { childId, storyId } = await startedBook();
        stubSafeStory(h);
        await h.caller.story.generate({ childId, storyId });
        expect(await balance(h.db, h.userId)).toBe(0);

        const retried = "Ayla wakes again, and the room is still still.";
        h.ai.stubText(promptFor("opening"), { narration: retried });
        h.ai.stubText(retried, ALLOW);
        await h.caller.story.regeneratePageText({
            childId,
            storyId,
            pageNumber: 1,
        });

        expect(await balance(h.db, h.userId)).toBe(0);
        expect(await ledgerOn(storyId)).toHaveLength(1);
    });

    it("shows the price and the balance on the Blueprint, and the shortfall when there is one", async () => {
        await guardian();
        const child = await h.caller.child.create({ ...STORY_PROFILE });
        const read = (kind: "short" | "full") =>
            h.caller.story.blueprint({
                childId: child.id,
                kind,
                brief: STORY_BRIEF,
                arc: STORY_ARC,
            });

        expect((await read("short")).cost).toEqual({
            price: 20,
            balance: 20,
            shortBy: 0,
        });
        expect((await read("full")).cost).toEqual({
            price: 40,
            balance: 20,
            shortBy: 20,
        });
    });

    it("starts and renders a Film as before, with no ledger rows", async () => {
        h = await createAuthedHarness({
            credits: 0,
            jobHandlers: filmJobHandlers(() => h),
        });
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);

        const made = await makeFilm(h, childId, storyId);

        expect(made.status).toBe("film_ready");
        expect(await ledgerOn(storyId)).toHaveLength(0);
        expect(await balance(h.db, h.userId)).toBe(20);
    });
});
