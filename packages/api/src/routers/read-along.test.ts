import { NARRATION_VOICES } from "@bramble/ai/voices";
import { book, type BookContent } from "@bramble/db/schema/book";
import { edition, READ_ALONG } from "@bramble/db/schema/edition";
import { bakeFrame } from "@bramble/film";
import type { StorageKey } from "@bramble/storage";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { runReadAlong } from "../jobs/readAlong";
import {
    buy,
    createAuthedHarness,
    type AuthedHarness,
} from "../testing/fixtures";
import {
    seedStory,
    startComposedStory,
    stubSafeStory,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * The Read-Along (SM7): a finalised Book read aloud as a video, in a Voice
 * asked for — one more Edition of the Book. Through the one seam, with the
 * job handlers run inline and the fake stitcher, asserting on what the
 * procedures return, what the database and storage hold, and what the
 * stitcher and the reader were handed.
 */

const [SARAH, GEORGE] = NARRATION_VOICES;

describe("Read-Along: request, render, store (SM7)", () => {
    let h: AuthedHarness;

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
                "book/read-along": (payload, step) =>
                    runReadAlong(
                        {
                            db: h.db,
                            ai: h.context.ai,
                            cache: h.context.cache,
                            storage: h.context.storage,
                            stitcher: h.stitcher,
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

    /**
     * Forgets what the fakes saw being made, keeping what storage holds:
     * the Book's art is read again by the Read-Along.
     */
    function forgetCalls() {
        h.ai.reset();
        h.jobs.reset();
        h.stitcher.reset();
    }

    /** A finalised Book, its making forgotten by the fakes. */
    async function finalisedBook() {
        const child = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: child.id });
        const started = await h.caller.story.start(
            startComposedStory(child.id),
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
        forgetCalls();
        return { childId: child.id, storyId: started.id, bookId: frozen.id };
    }

    const request = (childId: string, bookId: string, voice = SARAH!.id) =>
        h.caller.readAlong.request({ childId, bookId, voice });

    async function readAlongRows(bookId: string) {
        return h.db
            .select()
            .from(edition)
            .where(
                and(eq(edition.bookId, bookId), eq(edition.medium, READ_ALONG)),
            );
    }

    async function contentOf(bookId: string): Promise<BookContent> {
        const [row] = await h.db.select().from(book).where(eq(book.id, bookId));
        return row!.content;
    }

    /** The frame a Page of this Book bakes to, for comparison. */
    async function expectedFrame(
        content: BookContent,
        index: number,
        watermark: boolean,
    ) {
        const p = content.pages[index]!;
        const art = p.artKey
            ? (await h.storage.get("private", p.artKey as StorageKey))!.body
            : null;
        return Buffer.from(
            await bakeFrame(
                {
                    kind: "page",
                    pageNumber: p.pageNumber,
                    text: p.text,
                    textPlacement: p.textPlacement ?? "bottom",
                    art,
                },
                content.format ?? "portrait",
                { watermark },
            ),
        );
    }

    const handedFrames = () =>
        h.stitcher.calls.clips.map((clip) => Buffer.from(clip.frame));

    it("makes one Read-Along Edition in the Voice asked for, served by a signed URL to the stored video", async () => {
        const { childId, bookId } = await finalisedBook();

        const result = await request(childId, bookId);

        expect(result).toMatchObject({ voice: SARAH!.id, status: "ready" });
        const rows = await readAlongRows(bookId);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ voice: SARAH!.id });
        expect(rows[0]!.durationSeconds).toBeGreaterThan(0);

        const signed = await h.caller.readAlong.signedUrl({
            childId,
            editionId: rows[0]!.id,
        });
        expect(signed.url).toContain(rows[0]!.storageKey);
        expect(signed.fileName).toMatch(/\.mp4$/);
        const stored = await h.storage.get(
            "private",
            rows[0]!.storageKey as StorageKey,
        );
        expect(stored).not.toBeNull();
        expect(await h.stitcher.probe(stored!.body)).toMatchObject({
            hasAudio: true,
        });
    });

    it("hands the stitcher a clip per Page with its frozen words baked in and Narration in the Voice, plus the Cover, and calls no text or image model", async () => {
        const { childId, bookId } = await finalisedBook();

        await request(childId, bookId, GEORGE!.id);

        const content = await contentOf(bookId);
        const clips = h.stitcher.calls.clips;
        expect(clips).toHaveLength(content.pages.length + 1);
        // The Cover is the one clip with no Narration.
        expect(clips.filter((clip) => !clip.narration)).toHaveLength(1);

        const frames = handedFrames();
        for (let index = 0; index < content.pages.length; index += 1) {
            const frame = await expectedFrame(content, index, true);
            expect(frames.some((handed) => handed.equals(frame))).toBe(true);
        }

        // Every Page read verbatim, in the Voice asked for, and nothing else.
        expect(
            h.ai.speechCalls.map((call) => [call.voice, call.text]).sort(),
        ).toEqual(content.pages.map((p) => [GEORGE!.id, p.text]).sort());
        expect(h.ai.textCalls).toHaveLength(0);
        expect(h.ai.imageCalls).toHaveLength(0);
        // No Ambience: the request carries a Voice only.
        expect(h.stitcher.calls.assembles[0]?.ambience).toBeNull();
    });

    it("makes a Voice once however often it is asked for, and another Voice as another Edition", async () => {
        const { childId, bookId } = await finalisedBook();

        const first = await request(childId, bookId);
        const again = await request(childId, bookId);
        expect(again).toEqual(first);
        expect(
            h.jobs.published.filter(
                (event) => event.name === "book/read-along",
            ),
        ).toHaveLength(1);
        expect(await readAlongRows(bookId)).toHaveLength(1);

        await request(childId, bookId, GEORGE!.id);
        const rows = await readAlongRows(bookId);
        expect(rows.map((row) => row.voice).sort()).toEqual(
            [SARAH!.id, GEORGE!.id].sort(),
        );

        const { readAlongs } = await h.caller.readAlong.forBook({
            childId,
            bookId,
        });
        expect(
            readAlongs
                .filter((entry) => entry.status === "ready")
                .map((entry) => entry.voice)
                .sort(),
        ).toEqual([SARAH!.id, GEORGE!.id].sort());
    });

    it("refuses a Story that is not finalised, and a Film Story, as no Book", async () => {
        const { childId } = await finalisedBook();
        const draft = await seedStory(h.db, childId, { status: "draft" });
        const filmStory = await seedStory(h.db, childId, {
            form: "film",
            status: "film_ready",
        });

        for (const id of [draft, filmStory]) {
            await expect(request(childId, id)).rejects.toMatchObject({
                code: "NOT_FOUND",
            });
        }
        expect(h.jobs.published).toHaveLength(0);
    });

    it("refuses a Voice that is not on offer", async () => {
        const { childId, bookId } = await finalisedBook();
        await expect(
            request(childId, bookId, "not-a-voice"),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("watermarks the Read-Along of a watermarked Book, and not of an unwatermarked one", async () => {
        const { childId, bookId } = await finalisedBook();
        const content = await contentOf(bookId);

        // A free-tier Book's Editions are stamped (ADR 0004), and so is its
        // Read-Along.
        await request(childId, bookId);
        const stamped = await expectedFrame(content, 0, true);
        expect(handedFrames().some((f) => f.equals(stamped))).toBe(true);

        // Bought since: a Read-Along made from then on is clean (SM12).
        forgetCalls();
        await buy(h);
        await request(childId, bookId, GEORGE!.id);
        const clean = await expectedFrame(content, 0, false);
        expect(handedFrames().some((f) => f.equals(clean))).toBe(true);
        expect(handedFrames().some((f) => f.equals(stamped))).toBe(false);
    });

    it("leaves no Edition when the render fails, says so, and makes it when asked again", async () => {
        const { childId, bookId } = await finalisedBook();

        h.stitcher.forceProbe({ hasAudio: false });
        const failed = await request(childId, bookId);
        expect(failed).toMatchObject({ status: "failed" });
        expect(await readAlongRows(bookId)).toHaveLength(0);

        h.stitcher.forceProbe(null);
        const retried = await request(childId, bookId);
        expect(retried).toMatchObject({ status: "ready" });
        expect(await readAlongRows(bookId)).toHaveLength(1);
    });

    it("is removed with the Child", async () => {
        const { childId, bookId } = await finalisedBook();
        await request(childId, bookId);
        const [row] = await readAlongRows(bookId);
        expect(h.storage.keys("private")).toContain(row!.storageKey);

        await h.caller.child.delete({ childId });

        expect(
            h.storage
                .keys("private")
                .filter((key) => key.startsWith(`edition/${childId}/`)),
        ).toEqual([]);
        expect(h.storage.keys("private")).not.toContain(row!.storageKey);
    });
});
