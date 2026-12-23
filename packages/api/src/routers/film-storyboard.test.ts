import { creditLedger } from "@bramble/db/schema/credit";
import { film } from "@bramble/db/schema/film";
import { page, story } from "@bramble/db/schema/story";
import {
    IMAGE_SIZE_BY_FORMAT,
    SHOT_WORD_CAP,
    shotWordCount,
    textWellInstruction,
} from "@bramble/story";
import { asc, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { balance, spend } from "../credits";
import {
    confirmedFilm,
    createFilmChild,
    drawStoryboard,
    FILM_CONFIRMED,
    filmJobHandlers,
    plannedThread,
    stubSafeFilm,
} from "../testing/film-fixture";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import { promptFor } from "../testing/story-fixture";

/**
 * A Film is drawn to a Storyboard (SM17), through the one seam: the tRPC
 * caller with the Film jobs run inline. A new Account Holder starts with
 * the 20 sign-up Credits, which is exactly the Storyboard part of a Film's
 * price; the database, storage and the fakes are read for what was made.
 */

describe("A Film is drawn to a Storyboard (SM17)", () => {
    let h: AuthedHarness;

    afterEach(() => h?.reset());

    /** A new Account Holder: the 20 sign-up Credits, less any drained. */
    async function guardian(options: { drain?: number } = {}) {
        h = await createAuthedHarness({
            credits: 0,
            jobHandlers: filmJobHandlers(() => h),
        });
        if (options.drain) {
            await spend(h.db, {
                holderId: h.userId,
                product: "short_book",
                credits: options.drain,
                subjectId: `drain-${h.userId}`,
                key: `drain:${h.userId}`,
            });
        }
    }

    async function shotsOf(storyId: string) {
        return h.db
            .select()
            .from(page)
            .where(eq(page.storyId, storyId))
            .orderBy(asc(page.pageNumber));
    }

    async function statusOf(storyId: string) {
        const [row] = await h.db
            .select({
                status: story.status,
                failureReason: story.failureReason,
            })
            .from(story)
            .where(eq(story.id, storyId));
        return row!;
    }

    it("shows the whole price and its split on the Blueprint", async () => {
        await guardian();
        const childId = await createFilmChild(h);
        const { conversationId } = await confirmedFilm(h, childId);

        const { cost } = await h.caller.film.blueprint({
            childId,
            conversationId,
        });

        expect(cost).toEqual({
            storyboard: { price: 20, balance: 20, shortBy: 0 },
            animate: 80,
            total: 100,
        });
    });

    it("a Short Film spends 20 and waits at Storyboard with six Shots, each with words, a still and a Motion Note", async () => {
        await guardian();
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);

        const where = await drawStoryboard(h, childId, storyId);

        expect(where.status).toBe("storyboard");
        expect(await balance(h.db, h.userId)).toBe(0);
        const board = await h.caller.film.storyboard({ childId, storyId });
        expect(board.shots).toHaveLength(6);
        for (const [index, shot] of board.shots.entries()) {
            expect(shot.shotNumber).toBe(index + 1);
            expect(shot.text.length).toBeGreaterThan(0);
            expect(shot.motionNote).toBeTruthy();
            expect(shot.stillUrl).toEqual(expect.any(String));
        }
    });

    it("a Full Film has twelve Shots", async () => {
        h = await createAuthedHarness({
            jobHandlers: filmJobHandlers(() => h),
        });
        const childId = await createFilmChild(h);
        const started = await h.caller.film.start({
            childId,
            conversationId: await plannedThread(h, childId, "full"),
            kind: "full",
        });
        await h.caller.film.confirmSettings({
            childId,
            conversationId: started.conversationId,
            ...FILM_CONFIRMED,
        });

        const where = await drawStoryboard(h, childId, started.storyId);

        expect(where.status).toBe("storyboard");
        expect(await shotsOf(started.storyId)).toHaveLength(12);
    });

    it("with fewer than 20 Credits does no work and reports the price, the balance and the shortfall", async () => {
        await guardian({ drain: 5 });
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        h.reset();
        stubSafeFilm(h);

        await expect(
            h.caller.film.generate({ childId, storyId }),
        ).rejects.toMatchObject({
            code: "PAYMENT_REQUIRED",
            message: expect.stringMatching(/20 Credits.*have 15.*5 short/),
        });

        expect(h.jobs.published).toHaveLength(0);
        expect(h.ai.imageCalls).toHaveLength(0);
        expect((await statusOf(storyId)).status).toBe("draft");
        expect(await balance(h.db, h.userId)).toBe(15);
    });

    it("draws every still at the Format's aspect, edge to edge with no Text Well", async () => {
        await guardian();
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId, {
            settings: { format: "portrait" },
        });
        h.reset();

        await drawStoryboard(h, childId, storyId);

        const stills = h.ai.imageCalls.filter((call) =>
            call.prompt.includes("of a short film"),
        );
        expect(stills).toHaveLength(6);
        for (const call of stills) {
            expect(call.size).toEqual(IMAGE_SIZE_BY_FORMAT.portrait);
            expect(call.prompt).not.toContain(textWellInstruction("bottom"));
            expect(call.prompt).not.toContain(textWellInstruction("top"));
        }
    });

    it("keeps every Shot's words under the cap, asking again for a draft that runs over", async () => {
        await guardian();
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        stubSafeFilm(h);
        // The first draft of Shot 2 runs long; the second fits.
        const long = Array.from({ length: SHOT_WORD_CAP + 5 }, () => "Ayla")
            .join(" ")
            .concat(".");
        h.ai.stubText(promptFor("worry"), {
            narration: long,
            sceneNote: "Ayla at the table.",
            motionNote: "Ayla blinks.",
        });
        h.ai.stubText("Your previous attempt broke the reading level", {
            narration: "Ayla thinks about school.",
            sceneNote: "Ayla at the table.",
            motionNote: "Ayla blinks.",
        });
        h.ai.stubText("Ayla thinks about school.", {
            allowed: true,
            reason: null,
        });

        await h.caller.film.generate({ childId, storyId });

        expect((await statusOf(storyId)).status).toBe("storyboard");
        for (const shot of await shotsOf(storyId)) {
            expect(shotWordCount(shot.text)).toBeLessThanOrEqual(SHOT_WORD_CAP);
        }
    });

    it("a drawing failure leaves the balance where it began and the Story failed with a reason", async () => {
        await guardian();
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        stubSafeFilm(h);
        h.ai.failNext("of a short film", "server_error");

        await h.caller.film.generate({ childId, storyId });

        const after = await statusOf(storyId);
        expect(after.status).toBe("failed");
        expect(after.failureReason).toEqual(expect.any(String));
        expect(await balance(h.db, h.userId)).toBe(20);
        const rows = await h.db
            .select()
            .from(creditLedger)
            .where(eq(creditLedger.subjectId, storyId));
        expect(rows.map((row) => row.kind).sort()).toEqual(["refund", "spend"]);
    });

    it("makes no video call and no Narration call", async () => {
        await guardian();
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        h.reset();

        await drawStoryboard(h, childId, storyId);

        expect(h.ai.videoCalls).toHaveLength(0);
        expect(h.ai.speechCalls).toHaveLength(0);
    });

    it("Book procedures still refuse a Film Story", async () => {
        await guardian();
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        await drawStoryboard(h, childId, storyId);

        await expect(
            h.caller.story.retryPageIllustration({
                childId,
                storyId,
                pageNumber: 1,
            }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
        await expect(
            h.caller.story.generate({ childId, storyId }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    });

    it("an existing Camera-Move Film still resolves a signed URL", async () => {
        await guardian();
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        const [row] = await h.db
            .select({ profileVersionId: story.profileVersionId })
            .from(story)
            .where(eq(story.id, storyId));
        const [made] = await h.db
            .insert(film)
            .values({
                childId,
                storyId,
                profileVersionId: row!.profileVersionId,
                content: {
                    title: "Before Motion",
                    cover: {
                        frameKey: "film/x/y/cover-frame/a.png",
                        seconds: 3,
                    },
                    pages: [],
                },
                format: "landscape",
                voice: FILM_CONFIRMED.voice,
                mood: "brave",
                ambience: true,
                durationSeconds: 30,
                storageKey: `film/${childId}/${storyId}/film/abc.mp4`,
                watermark: true,
            })
            .returning();

        const signed = await h.caller.film.signedUrl({
            childId,
            filmId: made!.id,
        });

        expect(signed.url).toEqual(expect.any(String));
        expect(
            (await h.caller.film.getFilm({ childId, filmId: made!.id })).motion,
        ).toBe("camera_move");
    });
});
