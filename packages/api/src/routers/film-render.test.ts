import { film } from "@bramble/db/schema/film";
import { page, story } from "@bramble/db/schema/story";
import {
    cameraMove,
    COVER_SECONDS,
    filmSeconds,
    pageSeconds,
    readAmbience,
    type Stitcher,
} from "@bramble/film";
import type { StorageKey } from "@bramble/storage";
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runRenderFilm } from "../jobs/renderFilm";
import { RENDER_FAILURE_REASON } from "../jobs/stitch";
import {
    confirmedFilm,
    createFilmChild,
    FILM_CONFIRMED,
    filmJobHandlers,
    makeFilm,
} from "../testing/film-fixture";
import {
    buy,
    createAuthedHarness,
    type AuthedHarness,
} from "../testing/fixtures";
import { pageTextOf, STORY_ARC, stubSafeStory } from "../testing/story-fixture";

/**
 * FM6 (ADR 0013): the Film render. It reads only the frames and Narration
 * generation left, cuts one clip per Page with the rule's Camera Move and
 * the Page length rule, assembles them with the Mood's Ambience, checks the
 * result and freezes it into a `film` row that never changes. A Film that
 * fails, fails whole. One test per acceptance criterion, at the one seam:
 * the tRPC caller with both Film jobs run inline, the stitcher faked.
 */

const PAGES = STORY_ARC.beats.length;

describe("film render job (FM6)", () => {
    let h: AuthedHarness;
    /** A stitcher a test swaps in for one run; the harness's fake otherwise. */
    let stitcher: Stitcher | undefined;

    afterEach(() => {
        h.reset();
        stitcher = undefined;
    });

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: filmJobHandlers(() => h, { stitcher: () => stitcher }),
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    async function pageRows(storyId: string) {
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

    async function filmRows(storyId: string) {
        return h.db.select().from(film).where(eq(film.storyId, storyId));
    }

    async function bytesOf(key: string) {
        const stored = await h.storage.get("private", key as StorageKey);
        expect(stored, `stored object ${key}`).not.toBeNull();
        return Buffer.from(stored!.body);
    }

    /** The clip the stitcher was asked to cut from this frame. */
    async function clipOfFrame(frameKey: string) {
        const frame = await bytesOf(frameKey);
        const clips = h.stitcher.calls.clips.filter((clip) =>
            frame.equals(clip.frame),
        );
        expect(clips).toHaveLength(1);
        return clips[0]!;
    }

    it("cuts one clip per Page with the rule's Camera Move, length and Narration, assembles them with the Mood's Ambience, and stores the Film", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        h.ai.stubSpeech(pageTextOf("worry"), {
            bytes: new Uint8Array([0xff, 0xfb, 7, 7, 7]),
            durationSeconds: 7.5,
        });

        const after = await makeFilm(h, childId, storyId);
        expect(after.failureReason).toBeNull();
        expect(after.status).toBe("film_ready");
        expect(after.filmId).toBeTruthy();

        // The Cover first: its frame, no Narration, a slow push in, 3 s.
        const frozen = await storyRow(storyId);
        expect(h.stitcher.calls.clips).toHaveLength(PAGES + 1);
        const cover = await clipOfFrame(frozen.filmContent!.coverFrameKey);
        expect(cover.narration ?? null).toBeNull();
        expect(cover.seconds).toBe(COVER_SECONDS);
        expect(cover.move).toEqual(
            cameraMove({
                pageIndex: 0,
                pageCount: PAGES,
                mood: "brave",
                isCover: true,
            }),
        );

        // Every Page: its own frame and Narration, its move by position and
        // Mood, on screen for its Narration plus a breath.
        const rows = await pageRows(storyId);
        expect(rows).toHaveLength(PAGES);
        for (const [index, row] of rows.entries()) {
            const content = row.filmContent!;
            const clip = await clipOfFrame(content.frameKey!);
            expect(Buffer.from(clip.narration!)).toEqual(
                await bytesOf(content.narrationKey!),
            );
            expect(clip.move).toEqual(
                cameraMove({
                    pageIndex: index,
                    pageCount: PAGES,
                    mood: "brave",
                    isCover: false,
                }),
            );
            expect(clip.seconds).toBe(
                pageSeconds({ narrationSeconds: content.narrationSeconds }),
            );
            expect(clip.format).toBe("landscape");
        }
        const worry = rows.find((row) => row.text === pageTextOf("worry"))!;
        expect((await clipOfFrame(worry.filmContent!.frameKey!)).seconds).toBe(
            9,
        );
        expect(h.stitcher.calls.clips.at(-1)?.move.kind).toBe("settle");

        // One assemble, every clip, the brave Mood's Ambience under it.
        expect(h.stitcher.calls.assembles).toHaveLength(1);
        const assemble = h.stitcher.calls.assembles[0]!;
        expect(assemble.clips).toHaveLength(PAGES + 1);
        expect(assemble.format).toBe("landscape");
        expect(Buffer.from(assemble.ambience!)).toEqual(
            Buffer.from(await readAmbience("brave")),
        );

        // One step per clip, then assemble, probe and store.
        expect(h.jobs.steps).toContain("clip-cover");
        for (let n = 1; n <= PAGES; n += 1) {
            expect(h.jobs.steps).toContain(`clip-${n}`);
        }
        for (const id of ["assemble", "probe", "store"]) {
            expect(h.jobs.steps.filter((step) => step === id)).toHaveLength(1);
        }

        // The `film` row: what was chosen, how long it runs, where its mp4
        // is — in the private bucket, under the Child's Film prefix.
        const [made] = await filmRows(storyId);
        expect(made).toBeDefined();
        expect(made!.id).toBe(after.filmId);
        expect(made).toMatchObject({
            childId,
            storyId,
            profileVersionId: frozen.profileVersionId,
            format: "landscape",
            voice: FILM_CONFIRMED.voice,
            mood: "brave",
            ambience: true,
            watermark: true,
        });
        const expected = filmSeconds(
            h.stitcher.calls.clips.map((clip) => clip.seconds),
        );
        expect(made!.durationSeconds).toBeCloseTo(expected, 2);
        expect(made!.storageKey).toMatch(
            new RegExp(`^film/${childId}/${storyId}/film/`),
        );
        expect(h.storage.keys("private")).toContain(made!.storageKey);

        // The channel the Guardian has watched since writing ends complete.
        const latest = await h.cache.readProgress(storyId);
        expect(latest).toMatchObject({ state: "completed", terminal: true });
        expect(latest?.data).toMatchObject({
            filmed: true,
            filmId: made!.id,
        });
        const states = (await h.cache.readProgressSince(storyId, null)).map(
            (event) => event.state,
        );
        expect(states.lastIndexOf("filming")).toBeGreaterThan(
            states.lastIndexOf("narrating"),
        );
    });

    it("with Ambience switched off on the Blueprint, the Film is assembled with the Voice alone", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId, {
            ambience: false,
            settings: { mood: "cosy", format: "square" },
        });

        const after = await makeFilm(h, childId, storyId);
        expect(after.status).toBe("film_ready");

        expect(h.stitcher.calls.assembles).toHaveLength(1);
        expect(h.stitcher.calls.assembles[0]?.ambience ?? null).toBeNull();
        const [made] = await filmRows(storyId);
        expect(made).toMatchObject({
            ambience: false,
            mood: "cosy",
            format: "square",
        });
    });

    it("a Film its check finds silent fails the Story whole: a reason, no film row, the channel closed as failed", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        h.stitcher.forceProbe({ hasAudio: false });

        const after = await makeFilm(h, childId, storyId);
        expect(after.status).toBe("failed");
        expect(after.failureReason).toBe(RENDER_FAILURE_REASON);
        expect(after.filmId).toBeNull();
        expect(await filmRows(storyId)).toHaveLength(0);
        expect(h.jobs.steps).not.toContain("store");
        expect(await h.cache.readProgress(storyId)).toMatchObject({
            state: "failed",
            terminal: true,
        });
    });

    it("a Film its check finds the wrong length fails the Story whole, with no film row", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        h.stitcher.forceProbe({ durationSeconds: 1 });

        const after = await makeFilm(h, childId, storyId);
        expect(after.status).toBe("failed");
        expect(after.failureReason).toBe(RENDER_FAILURE_REASON);
        expect(await filmRows(storyId)).toHaveLength(0);
    });

    it("a clip that cannot be cut fails the Story whole, with a reason a Guardian can read", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        stitcher = {
            ...h.stitcher,
            clip: async () => {
                throw new Error("ffmpeg clip failed: Conversion failed!");
            },
        };

        const after = await makeFilm(h, childId, storyId);
        expect(after.status).toBe("failed");
        expect(after.failureReason).toBe(RENDER_FAILURE_REASON);
        expect(after.failureReason).not.toContain("ffmpeg");
        expect(await filmRows(storyId)).toHaveLength(0);
        expect(await h.cache.readProgress(storyId)).toMatchObject({
            state: "failed",
            terminal: true,
        });
    });

    it("the film row holds the Story's pages as they were frozen; a later Profile edit changes nothing on it", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        await makeFilm(h, childId, storyId);

        const rows = await pageRows(storyId);
        const frozen = await storyRow(storyId);
        const [made] = await filmRows(storyId);
        expect(made!.content.title).toBe(frozen.title);
        expect(made!.content.cover).toEqual({
            frameKey: frozen.filmContent!.coverFrameKey,
            seconds: COVER_SECONDS,
        });
        expect(made!.content.pages).toEqual(
            rows.map((row) => ({
                pageNumber: row.pageNumber,
                text: row.text,
                frameKey: row.filmContent!.frameKey,
                narrationKey: row.filmContent!.narrationKey,
                seconds: pageSeconds({
                    narrationSeconds: row.filmContent!.narrationSeconds,
                }),
            })),
        );

        await h.caller.child.update({ childId, name: "Aylin" });
        const edited = await h.caller.child.get({ childId });
        expect(edited.profileVersionId).not.toBe(made!.profileVersionId);

        const [still] = await filmRows(storyId);
        expect(still).toEqual(made);
    });

    it("re-running the render never updates the film row it already made", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        await makeFilm(h, childId, storyId);
        const [made] = await filmRows(storyId);
        const render = h.jobs.published.find(
            (event) => event.name === "film/render",
        )!;
        const clipsBefore = h.stitcher.calls.clips.length;

        const again = await runRenderFilm(
            {
                db: h.db,
                storage: h.storage,
                cache: h.cache,
                stitcher: h.stitcher,
            },
            render.data as { requestId: string; storyId: string },
            { run: (_id, handler) => handler() },
            2,
        );
        expect(again).toEqual({
            storyId,
            status: "film_ready",
            filmId: made!.id,
        });
        expect(h.stitcher.calls.clips).toHaveLength(clipsBefore);
        const rows = await filmRows(storyId);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(made);
        expect((await storyRow(storyId)).status).toBe("film_ready");
    });

    // Each retry test makes a Film more than once, end to end.
    describe("film.retry", { timeout: 60_000 }, () => {
        /** A Film that failed its check, then the stitcher put right. */
        async function failedFilm(childId: string) {
            const { storyId, conversationId } = await confirmedFilm(h, childId);
            h.stitcher.forceProbe({ hasAudio: false });
            const failed = await makeFilm(h, childId, storyId);
            expect(failed.status).toBe("failed");
            h.stitcher.forceProbe(null);
            // The fake model's answers are used up by the first run; the
            // retry generates again, so it needs them again.
            stubSafeStory(h);
            return { storyId, conversationId };
        }

        it("makes a new Film Story from the same frozen Blueprint and Brief, on its own progress channel; the failed one is kept", async () => {
            const childId = await createFilmChild(h);
            const failed = await failedFilm(childId);
            const before = await storyRow(failed.storyId);

            const retried = await h.caller.film.retry({
                childId,
                storyId: failed.storyId,
            });
            expect(retried.storyId).not.toBe(failed.storyId);
            expect(retried.jobId).toBe(retried.storyId);
            expect(retried.conversationId).toBe(failed.conversationId);

            const fresh = await storyRow(retried.storyId);
            expect(fresh.form).toBe("film");
            expect(fresh.kind).toBe(before.kind);
            expect(fresh.blueprint).toEqual(before.blueprint);
            expect(fresh.brief).toEqual(before.brief);
            expect(fresh.profileVersionId).toBe(before.profileVersionId);
            expect(fresh.retryOfStoryId).toBe(failed.storyId);
            expect(fresh.status).toBe("film_ready");

            // The failed Story stays as it was, with no Film.
            const kept = await storyRow(failed.storyId);
            expect(kept.status).toBe("failed");
            expect(await filmRows(failed.storyId)).toHaveLength(0);
            expect(await filmRows(retried.storyId)).toHaveLength(1);

            // A new channel: the old one still says failed.
            expect(await h.cache.readProgress(failed.storyId)).toMatchObject({
                state: "failed",
                terminal: true,
            });
            expect(await h.cache.readProgress(retried.storyId)).toMatchObject({
                state: "completed",
                terminal: true,
            });

            // The thread now points at the attempt that is current.
            const threads = await h.caller.story.conversations({
                childId,
                form: "film",
            });
            expect(
                threads.find((t) => t.id === failed.conversationId)?.storyId,
            ).toBe(retried.storyId);

            // The failed one is not made again behind the retry's back.
            await expect(
                h.caller.film.generate({ childId, storyId: failed.storyId }),
            ).rejects.toMatchObject({ code: "CONFLICT" });
        });

        it("asked twice, hands back the same new Story rather than making a second", async () => {
            const childId = await createFilmChild(h);
            const failed = await failedFilm(childId);

            const first = await h.caller.film.retry({
                childId,
                storyId: failed.storyId,
            });
            const second = await h.caller.film.retry({
                childId,
                storyId: failed.storyId,
            });
            expect(second.storyId).toBe(first.storyId);
            expect(second.published).toBe(false);
            const retries = await h.db
                .select({ id: story.id })
                .from(story)
                .where(eq(story.retryOfStoryId, failed.storyId));
            expect(retries).toHaveLength(1);
        });

        it("consumes nothing on the free tier: the retry is made, stamped, and failing again can be tried again again", async () => {
            const childId = await createFilmChild(h);

            const failed = await failedFilm(childId);
            const retried = await h.caller.film.retry({
                childId,
                storyId: failed.storyId,
            });
            const [made] = await filmRows(retried.storyId);
            expect(made?.watermark).toBe(true);

            const again = await failedFilm(childId);
            const retriedAgain = await h.caller.film.retry({
                childId,
                storyId: again.storyId,
            });
            expect((await storyRow(retriedAgain.storyId)).status).toBe(
                "film_ready",
            );
        });

        it("consumes nothing on the paid tier: the retry is clean and moves no Credits", async () => {
            const childId = await createFilmChild(h);
            await buy(h);

            const failed = await failedFilm(childId);
            const retried = await h.caller.film.retry({
                childId,
                storyId: failed.storyId,
            });
            const [made] = await filmRows(retried.storyId);
            expect(made?.watermark).toBe(false);
            expect(
                (await h.caller.account.summary()).credits.history.filter(
                    (entry) => entry.kind === "spent",
                ),
            ).toEqual([]);
        });

        it("refuses a Film that did not fail, and one a safety check stopped", async () => {
            const childId = await createFilmChild(h);
            const { storyId } = await confirmedFilm(h, childId);
            await makeFilm(h, childId, storyId);
            await expect(
                h.caller.film.retry({ childId, storyId }),
            ).rejects.toMatchObject({ code: "CONFLICT" });

            const refused = await failedFilm(childId);
            await h.db
                .update(story)
                .set({ failureCode: "refused" })
                .where(eq(story.id, refused.storyId));
            await expect(
                h.caller.film.retry({ childId, storyId: refused.storyId }),
            ).rejects.toMatchObject({ code: "CONFLICT" });
        });

        it("is not reachable for a Child the caller does not guard", async () => {
            const childId = await createFilmChild(h);
            const failed = await failedFilm(childId);
            const stranger = await createAuthedHarness({ name: "Stranger" });
            await expect(
                stranger.caller.film.retry({
                    childId,
                    storyId: failed.storyId,
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });
    });
});
