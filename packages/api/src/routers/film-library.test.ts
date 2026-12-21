import { book, type BookContent } from "@bramble/db/schema/book";
import { film } from "@bramble/db/schema/film";
import { story } from "@bramble/db/schema/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import {
    confirmedFilm,
    createFilmChild,
    FILM_BASE_URL,
    filmJobHandlers,
    makeFilm,
} from "../testing/film-fixture";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import { STORY_PROFILE } from "../testing/story-fixture";
import { EDITION_URL_TTL_SECONDS } from "./edition";

/**
 * FM7 (ADR 0013): a made Film sits in the Library beside the Books, is
 * watched and downloaded through a short-lived signed URL like an Edition,
 * goes with the per-Child purge, and announces itself — made or failed —
 * by email. Asserted through the caller, the database, what reached
 * storage and what was sent.
 */

describe("Films in the Library, by signed URL, purged and emailed (FM7)", () => {
    let h: AuthedHarness;

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: filmJobHandlers(() => h),
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    /** A finalised Book under this Child, made at `createdAt`. */
    async function insertBook(childId: string, title: string, createdAt: Date) {
        const view = await h.caller.child.get({ childId });
        const storyId = crypto.randomUUID();
        await h.db.insert(story).values({
            id: storyId,
            childId,
            profileVersionId: view.profileVersionId,
            status: "finalised",
            intakeAnswers: {},
        });
        const content: BookContent = {
            title,
            dedication: null,
            parentLetter: null,
            pages: [{ pageNumber: 1, text: "Once upon a time.", artKey: null }],
            coverKey: null,
            skeletonVersionId: null,
            profileVersionId: view.profileVersionId,
        };
        const [row] = await h.db
            .insert(book)
            .values({ childId, storyId, content, createdAt })
            .returning();
        return row!;
    }

    /** A made Film under this Child; its `film` row. */
    async function madeFilm(childId: string) {
        const { storyId } = await confirmedFilm(h, childId);
        const made = await makeFilm(h, childId, storyId);
        expect(made.status).toBe("film_ready");
        const [row] = await h.db
            .select()
            .from(film)
            .where(eq(film.storyId, storyId));
        // Every Film made so far moves by Camera Move (SM7).
        expect(row?.motion).toBe("camera_move");
        return row!;
    }

    it("lists a Book and a Film together, in the order they were made, each with its discriminator and the Film with a URL that expires", async () => {
        const childId = await createFilmChild(h);
        const older = await insertBook(
            childId,
            "The First Book",
            new Date(Date.now() - 60 * 60 * 1000),
        );
        const made = await madeFilm(childId);
        const newer = await insertBook(
            childId,
            "The Next Book",
            new Date(Date.now() + 60 * 60 * 1000),
        );

        const shelf = await h.caller.library.list({ childId });
        expect(shelf.map((item) => [item.kind, item.id])).toEqual([
            ["book", older.id],
            ["film", made.id],
            ["book", newer.id],
        ]);

        const entry = shelf[1]!;
        if (entry.kind !== "film") throw new Error("expected a Film");
        expect(entry).toMatchObject({
            title: made.content.title,
            format: made.format,
            durationSeconds: made.durationSeconds,
            watermark: true,
        });
        expect(entry.url).toContain(made.storageKey);
        const signed = h.storage.signed.filter(
            (s) => s.key === made.storageKey,
        );
        expect(signed.length).toBeGreaterThan(0);
        for (const s of signed) {
            expect(s.bucket).toBe("private");
            expect(s.expiresInSeconds).toBe(EDITION_URL_TTL_SECONDS);
        }
        expect(entry.expiresAt.getTime()).toBeLessThanOrEqual(
            Date.now() + EDITION_URL_TTL_SECONDS * 1000,
        );

        // The Books-only read is unchanged by Films.
        const books = await h.caller.library.listForChild({ childId });
        expect(books.map((b) => b.id)).toEqual([older.id, newer.id]);
    });

    it("signs the mp4 for the player and the download button with an Edition's lifetime, and reads the Film by its id", async () => {
        const childId = await createFilmChild(h);
        const made = await madeFilm(childId);

        const got = await h.caller.film.getFilm({ childId, filmId: made.id });
        expect(got).toMatchObject({
            id: made.id,
            storyId: made.storyId,
            title: made.content.title,
            format: made.format,
            durationSeconds: made.durationSeconds,
            watermark: made.watermark,
        });
        expect(JSON.stringify(got)).not.toContain(made.storageKey);

        const signed = await h.caller.film.signedUrl({
            childId,
            filmId: made.id,
        });
        expect(signed.url).toContain(made.storageKey);
        expect(signed.expiresInSeconds).toBe(EDITION_URL_TTL_SECONDS);
        expect(signed.fileName).toMatch(/\.mp4$/);
        expect(h.storage.signed.at(-1)).toEqual({
            bucket: "private",
            key: made.storageKey,
            expiresInSeconds: EDITION_URL_TTL_SECONDS,
        });

        // `film.get` on the Story points at the Film it made.
        const where = await h.caller.film.get({
            childId,
            storyId: made.storyId,
        });
        expect(where.filmId).toBe(made.id);
    });

    it("will not sign a Film URL for a Guardian without authority over the Child", async () => {
        const childId = await createFilmChild(h);
        const made = await madeFilm(childId);

        const stranger = await createAuthedHarness({ name: "Stranger" });
        await expect(
            stranger.caller.film.signedUrl({ childId, filmId: made.id }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(
            stranger.caller.film.getFilm({ childId, filmId: made.id }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(
            stranger.caller.library.list({ childId }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });

        // Nor through a Child the caller does guard: the Film is not there.
        const ownChild = await stranger.caller.child.create({
            ...STORY_PROFILE,
            name: "Mina",
        });
        await expect(
            stranger.caller.film.signedUrl({
                childId: ownChild.id,
                filmId: made.id,
            }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        expect(
            stranger.storage.signed.filter((s) => s.key === made.storageKey),
        ).toHaveLength(0);
    });

    it("keeps a Film that failed off the shelf", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await confirmedFilm(h, childId);
        h.stitcher.forceProbe({ hasAudio: false });
        const failed = await makeFilm(h, childId, storyId);
        expect(failed.status).toBe("failed");

        const shelf = await h.caller.library.list({ childId });
        expect(shelf.filter((item) => item.kind === "film")).toHaveLength(0);
    });

    it("purges the Child's Films: no film row and no key under the Child's Film prefix remain", async () => {
        const childId = await createFilmChild(h);
        const made = await madeFilm(childId);
        const prefix = `film/${childId}/`;
        const before = h.storage
            .keys("private")
            .filter((key) => key.startsWith(prefix));
        // Frames, Narration, clips and the mp4 all live under it.
        expect(before).toContain(made.storageKey);
        for (const purpose of ["/frame-1/", "/narration-1/", "/clip-1/"]) {
            expect(before.some((key) => key.includes(purpose))).toBe(true);
        }

        await h.caller.child.delete({ childId });

        expect(
            await h.db.select().from(film).where(eq(film.childId, childId)),
        ).toHaveLength(0);
        expect(
            [...h.storage.keys("private"), ...h.storage.keys("public")].filter(
                (key) => key.startsWith(prefix),
            ),
        ).toHaveLength(0);
    });

    describe("email", () => {
        const sentTo = () =>
            h.email.sent.filter((m) => m.to === h.session.user.email);

        it("a made Film sends exactly one email, linking to the Film", async () => {
            const childId = await createFilmChild(h);
            const made = await madeFilm(childId);

            const mail = sentTo();
            expect(mail).toHaveLength(1);
            expect(mail[0]!.subject).toMatch(/ready to watch/);
            expect(mail[0]!.text).toContain(
                `${FILM_BASE_URL}/films/${made.id}?child=${childId}`,
            );
            expect(mail[0]!.unsubscribeUrl).toBeTruthy();
        });

        it("a Film that fails in the render sends exactly one email, linking to where it can be tried again", async () => {
            const childId = await createFilmChild(h);
            const { storyId } = await confirmedFilm(h, childId);
            h.stitcher.forceProbe({ hasAudio: false });
            await makeFilm(h, childId, storyId);

            const mail = sentTo();
            expect(mail).toHaveLength(1);
            expect(mail[0]!.subject).toMatch(/did not come out/);
            expect(mail[0]!.text).toContain(
                `${FILM_BASE_URL}/films/${storyId}?child=${childId}`,
            );
            expect(mail[0]!.text).toContain("Trying again");
        });

        it("a Film that fails before the render sends exactly one email too", async () => {
            const childId = await createFilmChild(h);
            const { storyId } = await confirmedFilm(h, childId);
            h.ai.failNext(
                "This is page 3 of 6, framed as",
                "server_error",
                "provider unavailable",
            );
            const failed = await makeFilm(h, childId, storyId);
            expect(failed.status).toBe("failed");

            const mail = sentTo();
            expect(mail).toHaveLength(1);
            expect(mail[0]!.subject).toMatch(/did not come out/);
            expect(mail[0]!.text).not.toContain("provider unavailable");
        });
    });
});
