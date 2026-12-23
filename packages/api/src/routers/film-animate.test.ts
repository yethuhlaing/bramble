import { creditLedger } from "@bramble/db/schema/credit";
import { film } from "@bramble/db/schema/film";
import { page, story } from "@bramble/db/schema/story";
import { FRAME_SIZE } from "@bramble/film";
import type { StorageKey } from "@bramble/storage";
import { asc, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { balance } from "../credits";
import { runAnimateFilm } from "../jobs/animateFilm";
import {
    confirmedFilm,
    createFilmChild,
    drawStoryboard,
    filmJobHandlers,
} from "../testing/film-fixture";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import { ALLOW, pageTextOf } from "../testing/story-fixture";

/**
 * Animate (SM19): the rest of the price charged with the move into
 * animating, a Narration and a generated clip per Shot, the cut assembled
 * behind a still Cover, the Story waiting at review, and accept putting the
 * Film in the Library. Through the caller with the Film jobs run inline;
 * the fakes are read for what the video role and the stitcher were asked.
 */

describe("Animate: clips, assembly and review (SM19)", () => {
    let h: AuthedHarness;

    afterEach(() => h?.reset());

    /** A Guardian with `credits` beyond the sign-up grant. */
    async function guardian(credits: number) {
        h = await createAuthedHarness({
            credits,
            jobHandlers: filmJobHandlers(() => h),
        });
    }

    /** A Short Film waiting at its Storyboard, landscape. */
    async function atStoryboard() {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        expect((await drawStoryboard(h, childId, storyId)).status).toBe(
            "storyboard",
        );
        return { childId, storyId };
    }

    async function shots(storyId: string) {
        return h.db
            .select()
            .from(page)
            .where(eq(page.storyId, storyId))
            .orderBy(asc(page.pageNumber));
    }

    async function storyRow(storyId: string) {
        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId));
        return row!;
    }

    it("spends 80, animates each Shot from its still and Motion Note, and waits at review with a playable link", async () => {
        await guardian(80);
        const { childId, storyId } = await atStoryboard();
        expect(await balance(h.db, h.userId)).toBe(80);
        const drawn = await shots(storyId);

        await h.caller.film.animate({ childId, storyId });

        expect(await balance(h.db, h.userId)).toBe(0);
        expect((await storyRow(storyId)).status).toBe("film_review");
        expect(h.ai.videoCalls).toHaveLength(6);
        for (const shot of drawn) {
            const call = h.ai.videoCalls.find(
                (c) => c.purpose === `animation-${shot.pageNumber}`,
            );
            expect(call?.startImageUrl).toContain(shot.artKey!);
            expect(call?.motionNote).toBe(shot.motionNote);
            // The model is never given the Shot's words.
            expect(call?.motionNote).not.toContain(shot.text);
        }

        const review = await h.caller.film.review({ childId, storyId });
        const cut = (await storyRow(storyId)).filmContent!.cut;
        expect(review.url).toContain(cut.storageKey);
        expect(
            await h.storage.exists("private", cut.storageKey as StorageKey),
        ).toBe(true);
    });

    it("is never animated unpaid: without the remainder, no Narration, video or stitcher call", async () => {
        await guardian(0);
        const { childId, storyId } = await atStoryboard();
        h.reset();

        await expect(
            h.caller.film.animate({ childId, storyId }),
        ).rejects.toMatchObject({
            code: "PAYMENT_REQUIRED",
            message: expect.stringMatching(/80 Credits.*have 0.*80 short/),
        });

        expect(h.ai.speechCalls).toHaveLength(0);
        expect(h.ai.videoCalls).toHaveLength(0);
        expect(h.stitcher.calls.shots).toHaveLength(0);
        expect(h.stitcher.calls.assembles).toHaveLength(0);
        expect((await storyRow(storyId)).status).toBe("storyboard");
    });

    it("scales every clip to the Format's frame with its Narration, and keeps the Cover a still with a Camera Move", async () => {
        await guardian(1000);
        const { childId, storyId } = await atStoryboard();

        await h.caller.film.animate({ childId, storyId });

        const made = await shots(storyId);
        expect(h.stitcher.calls.shots).toHaveLength(6);
        for (const [index, request] of h.stitcher.calls.shots.entries()) {
            expect(request.scaleTo).toEqual(FRAME_SIZE.landscape);
            const narration = await h.storage.get(
                "private",
                made[index]!.filmContent!.narrationKey as StorageKey,
            );
            expect(request.narration).toEqual(narration!.body);
            expect(request.seconds).toBeGreaterThanOrEqual(
                made[index]!.filmContent!.clipSeconds!,
            );
        }
        expect(h.stitcher.calls.clips).toHaveLength(1);
        expect(h.stitcher.calls.clips[0]).toMatchObject({
            narration: null,
            move: { kind: "push_in" },
            format: "landscape",
        });
        expect(h.stitcher.calls.assembles).toHaveLength(1);
        expect(h.stitcher.calls.assembles[0]!.clips).toHaveLength(7);
    });

    it("a Narration too long for the longest clip is rewritten shorter once and spoken again", async () => {
        await guardian(1000);
        const { childId, storyId } = await atStoryboard();
        const original = pageTextOf("opening");
        h.ai.stubSpeech(original, {
            bytes: new Uint8Array([0xff, 0xfb, 1, 2]),
            durationSeconds: 14,
        });
        const shorter = "Ayla wakes, and lies still.";
        h.ai.stubText("runs too long when read aloud", { text: shorter });
        h.ai.stubText(shorter, ALLOW);

        await h.caller.film.animate({ childId, storyId });

        const [first] = await shots(storyId);
        expect(first!.text).toBe(shorter);
        expect(
            h.ai.speechCalls.filter((c) => c.text === original),
        ).toHaveLength(1);
        expect(h.ai.speechCalls.filter((c) => c.text === shorter)).toHaveLength(
            1,
        );
        expect(first!.filmContent!.clipSeconds).toBeLessThanOrEqual(10);
    });

    it("accept finishes the Story and shelves the Film as generated motion, unwatermarked; before accept it is not there", async () => {
        await guardian(1000);
        const { childId, storyId } = await atStoryboard();
        await h.caller.film.animate({ childId, storyId });
        const shelved = async () =>
            (await h.caller.library.list({ childId })).filter(
                (item) => item.kind === "film",
            );
        expect(await shelved()).toHaveLength(0);

        const { filmId } = await h.caller.film.accept({ childId, storyId });

        expect((await storyRow(storyId)).status).toBe("film_ready");
        const [entry] = await shelved();
        expect(entry).toMatchObject({
            id: filmId,
            motion: "generated",
            watermark: false,
        });
        const [row] = await h.db.select().from(film).where(eq(film.id, filmId));
        expect(row!.content).toMatchObject({
            shots: expect.arrayContaining([
                expect.objectContaining({ shotNumber: 1 }),
            ]),
        });
        // Accepting again is the same Film.
        expect(await h.caller.film.accept({ childId, storyId })).toEqual({
            filmId,
        });
    });

    it("a Shot the video model fails gives the Animate charge back and returns the Story to Storyboard", async () => {
        await guardian(80);
        const { childId, storyId } = await atStoryboard();
        const before = await balance(h.db, h.userId);
        h.ai.failVideo("animation-3");

        await h.caller.film.animate({ childId, storyId });

        expect(await balance(h.db, h.userId)).toBe(before);
        expect((await storyRow(storyId)).status).toBe("storyboard");
        const rows = await h.db
            .select()
            .from(creditLedger)
            .where(eq(creditLedger.subjectId, storyId));
        // The Storyboard charge stays; only the Animate charge came back.
        const refunded = rows.filter((row) => row.kind === "refund");
        expect(refunded.map((row) => row.reason)).toEqual([
            "short_film_animate",
        ]);
    });

    it("a refused Shot is told apart from a failure, and is handled the same way here", async () => {
        await guardian(80);
        const { childId, storyId } = await atStoryboard();
        h.ai.refuseVideo("animation-2");

        await h.caller.film.animate({ childId, storyId });

        expect((await storyRow(storyId)).status).toBe("storyboard");
        expect(await balance(h.db, h.userId)).toBe(80);
    });

    it("re-running the job's steps charges nothing further and makes no second Film", async () => {
        await guardian(1000);
        const { childId, storyId } = await atStoryboard();
        await h.caller.film.animate({ childId, storyId });
        const cut = (await storyRow(storyId)).filmContent!.cut;
        const ledger = await h.db
            .select()
            .from(creditLedger)
            .where(eq(creditLedger.subjectId, storyId));
        h.reset();

        await runAnimateFilm(
            {
                db: h.db,
                ai: h.context.ai,
                storage: h.context.storage,
                cache: h.context.cache,
                stitcher: h.stitcher,
            },
            { storyId, requestId: "rerun" },
            { run: (_id, handler) => handler() },
            2,
        );

        expect(h.ai.videoCalls).toHaveLength(0);
        expect(h.stitcher.calls.assembles).toHaveLength(0);
        expect((await storyRow(storyId)).filmContent!.cut).toEqual(cut);
        expect(
            await h.db
                .select()
                .from(creditLedger)
                .where(eq(creditLedger.subjectId, storyId)),
        ).toEqual(ledger);
        await h.caller.film.accept({ childId, storyId });
        await h.caller.film.accept({ childId, storyId });
        expect(
            await h.db.select().from(film).where(eq(film.storyId, storyId)),
        ).toHaveLength(1);
    });
});
