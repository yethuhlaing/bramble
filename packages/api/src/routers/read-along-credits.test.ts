import { NARRATION_VOICES } from "@bramble/ai/voices";
import { creditLedger } from "@bramble/db/schema/credit";
import { edition, READ_ALONG } from "@bramble/db/schema/edition";
import type { EventPayload } from "@bramble/jobs";
import { and, eq, like } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { balance } from "../credits";
import { runGenerateStory } from "../jobs/generateStory";
import { runReadAlong } from "../jobs/readAlong";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    startComposedStory,
    stubSafeStory,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * A Read-Along costs Credits (SM14): charged when it is asked for, at the
 * price for the Book's kind, refused before any work without the Credits,
 * and given back in full when the render fails on Bramble's side. Through
 * the one seam, with the job handlers run inline.
 */

const [SARAH, GEORGE] = NARRATION_VOICES;

describe("A Read-Along costs Credits (SM14)", () => {
    let h: AuthedHarness;

    afterEach(() => h?.reset());

    const services = () => ({
        db: h.db,
        ai: h.context.ai,
        cache: h.context.cache,
        storage: h.context.storage,
        stitcher: h.stitcher,
    });

    /** A Guardian with `credits` beyond the sign-up grant. */
    async function guardian(credits?: number) {
        h = await createAuthedHarness({
            credits,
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
                "book/read-along": (payload, step) =>
                    runReadAlong(services(), payload, step, 2),
            },
        });
    }

    /** A finalised Book, its making forgotten by the fakes. */
    async function finalisedBook(kind: "short" | "full" = "short") {
        const child = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: child.id });
        const started = await h.caller.story.start(
            startComposedStory(child.id, kind),
        );
        stubSafeStory(h);
        await h.caller.story.generate({
            childId: child.id,
            storyId: started.id,
        });
        const frozen = await h.caller.story.finalise({
            childId: child.id,
            storyId: started.id,
        });
        h.ai.reset();
        h.jobs.reset();
        h.stitcher.reset();
        return { childId: child.id, bookId: frozen.id };
    }

    const request = (childId: string, bookId: string, voice = SARAH!.id) =>
        h.caller.readAlong.request({ childId, bookId, voice });

    const balanceNow = () => balance(h.db, h.userId);

    /** Every ledger row a Book's Read-Alongs moved. */
    const ledgerOn = (bookId: string) =>
        h.db
            .select()
            .from(creditLedger)
            .where(like(creditLedger.subjectId, `read-along:${bookId}:%`));

    const readAlongRows = (bookId: string) =>
        h.db
            .select()
            .from(edition)
            .where(
                and(eq(edition.bookId, bookId), eq(edition.medium, READ_ALONG)),
            );

    it("spends 15 for a Short Book's Read-Along and 25 for a Full Book's", async () => {
        await guardian();
        const short = await finalisedBook("short");
        const full = await finalisedBook("full");

        const start = await balanceNow();
        await request(short.childId, short.bookId);
        expect(await balanceNow()).toBe(start - 15);
        await request(full.childId, full.bookId);
        expect(await balanceNow()).toBe(start - 15 - 25);

        const { credits } = await h.caller.account.summary();
        expect(credits.history[0]).toMatchObject({
            kind: "spent",
            credits: 25,
            label: `Read-Along of a Full Book for ${STORY_PROFILE.name}, read by ${SARAH!.name}`,
        });
    });

    it("makes and charges a Voice once however often it is asked for; a second Voice is charged again", async () => {
        await guardian();
        const { childId, bookId } = await finalisedBook();
        const start = await balanceNow();

        await request(childId, bookId);
        await request(childId, bookId);
        expect(await readAlongRows(bookId)).toHaveLength(1);
        expect(await balanceNow()).toBe(start - 15);

        await request(childId, bookId, GEORGE!.id);
        expect(await readAlongRows(bookId)).toHaveLength(2);
        expect(await balanceNow()).toBe(start - 30);
        expect(await ledgerOn(bookId)).toHaveLength(2);
    });

    it("refuses a request without enough Credits before any work, with the price, the balance and the shortfall", async () => {
        // The sign-up grant pays for the Short Book and nothing more.
        await guardian(0);
        const { childId, bookId } = await finalisedBook();
        expect(await balanceNow()).toBe(0);

        await expect(request(childId, bookId)).rejects.toMatchObject({
            code: "PAYMENT_REQUIRED",
            message: expect.stringMatching(/15 Credits.*have 0.*15 short/),
        });

        expect(h.ai.speechCalls).toHaveLength(0);
        expect(h.stitcher.calls.clips).toHaveLength(0);
        expect(h.jobs.published).toHaveLength(0);
        expect(await readAlongRows(bookId)).toHaveLength(0);
        expect(await ledgerOn(bookId)).toHaveLength(0);
        // Nothing is said to be on its way.
        const { readAlongs } = await h.caller.readAlong.forBook({
            childId,
            bookId,
        });
        expect(readAlongs[0]).toMatchObject({ status: "none" });
    });

    it("gives the Credits back when the render fails, and charges again when asked again", async () => {
        await guardian();
        const { childId, bookId } = await finalisedBook();
        const start = await balanceNow();

        h.stitcher.forceProbe({ hasAudio: false });
        expect(await request(childId, bookId)).toMatchObject({
            status: "failed",
        });
        expect(await balanceNow()).toBe(start);
        const { credits } = await h.caller.account.summary();
        expect(credits.history.slice(0, 2).map((e) => e.kind)).toEqual([
            "refunded",
            "spent",
        ]);

        h.stitcher.forceProbe(null);
        expect(await request(childId, bookId)).toMatchObject({
            status: "ready",
        });
        expect(await balanceNow()).toBe(start - 15);
    });

    it("moves no Credits when the render job's steps run again", async () => {
        await guardian();
        const { childId, bookId } = await finalisedBook();
        const start = await balanceNow();

        h.stitcher.forceProbe({ hasAudio: false });
        await request(childId, bookId);
        const [published] = h.jobs.published;
        const payload = published!.data as EventPayload<"book/read-along">;
        const before = await ledgerOn(bookId);

        // The same event, run again from the top: it fails the same way and
        // gives back nothing more.
        await runReadAlong(
            services(),
            payload,
            { run: (_id, handler) => handler() },
            2,
        );
        expect(await ledgerOn(bookId)).toHaveLength(before.length);
        expect(await balanceNow()).toBe(start);

        // Made, then run again: the one made stands and nothing moves.
        h.stitcher.forceProbe(null);
        await request(childId, bookId);
        const made = await ledgerOn(bookId);
        await runReadAlong(
            services(),
            { ...payload, requestId: "rerun" },
            { run: (_id, handler) => handler() },
            2,
        );
        expect(await ledgerOn(bookId)).toHaveLength(made.length);
        expect(await balanceNow()).toBe(start - 15);
    });

    it("shows the price and the balance before confirming, and the shortfall when there is one", async () => {
        await guardian(0);
        const { childId, bookId } = await finalisedBook();

        const { cost } = await h.caller.readAlong.forBook({ childId, bookId });

        expect(cost).toEqual({ price: 15, balance: 0, shortBy: 15 });
    });
});
