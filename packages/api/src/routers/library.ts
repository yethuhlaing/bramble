import type { Database } from "@bramble/db";
import { book, bookRead } from "@bramble/db/schema/book";
import { film } from "@bramble/db/schema/film";
import type { Storage, StorageKey } from "@bramble/storage";
import { TRPCError } from "@trpc/server";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";

import { router } from "../index";
import { childProcedure } from "../procedures/child";
import { madeFilmView, signFilm } from "./film";

/**
 * The Child Library (S13): every Book — and since ADR 0013 every Film — for
 * a Child, in chronological order: the surface that makes the Series feel
 * like a Series. Per ADR 0001 the Library belongs to the Child, not to the
 * account that paid: access is the Guardianship lookup in `childProcedure`,
 * so it survives a change of family.
 *
 * Re-reads are the retention proxy. Each open recorded via `recordReread`
 * inserts a `book_read` row (the Book row itself is immutable, ADR 0002);
 * the count a shelf row carries is the number of recorded reads.
 */

/** How long a Guardian's read of a Cover stays valid. */
const COVER_URL_TTL_SECONDS = 3600;

/** Signs a private-bucket image for the shelf, null passing through. */
function signCover(storage: Storage, key: string | null) {
    return key
        ? storage.signedUrl("private", key as StorageKey, COVER_URL_TTL_SECONDS)
        : Promise.resolve(null);
}

/**
 * Every Book for this Child, oldest first (reading order of the Series).
 * Covers live in the PRIVATE bucket, so each row carries a short-lived
 * signed URL rather than the stored key as a location.
 */
async function shelfBooks(db: Database, storage: Storage, childId: string) {
    const rows = await db
        .select({
            book,
            rereadCount: count(bookRead.id),
        })
        .from(book)
        .leftJoin(bookRead, eq(bookRead.bookId, book.id))
        .where(eq(book.childId, childId))
        .groupBy(book.id)
        .orderBy(asc(book.createdAt));

    return Promise.all(
        rows.map(async ({ book: row, rereadCount }) => ({
            id: row.id,
            title: row.content.title,
            coverUrl: await signCover(storage, row.content.coverKey),
            createdAt: row.createdAt,
            rereadCount,
        })),
    );
}

/**
 * Every made Film for this Child, oldest first (ADR 0013). Only `film`
 * rows: a Film Story that failed never had one, so it never stands here.
 * Each carries its mp4 by a signed URL with an Edition's lifetime, and its
 * Cover frame as the poster.
 */
async function shelfFilms(db: Database, storage: Storage, childId: string) {
    const rows = await db
        .select()
        .from(film)
        .where(eq(film.childId, childId))
        .orderBy(asc(film.createdAt));

    return Promise.all(
        rows.map(async (row) => {
            const signed = await signFilm(storage, row);
            return {
                ...madeFilmView(row),
                url: signed.url,
                expiresAt: signed.expiresAt,
                posterUrl: await signCover(storage, row.content.cover.frameKey),
            };
        }),
    );
}

export const libraryRouter = router({
    /**
     * The shelf as it was before Films: every Book for this Child, oldest
     * first. `list` is the whole shelf.
     */
    listForChild: childProcedure.query(({ ctx }) =>
        shelfBooks(ctx.db, ctx.storage, ctx.child.id),
    ),

    /**
     * The whole shelf (ADR 0013): Books and Films together in the order
     * they were made, each tagged with `kind` so a reader can tell a Book
     * from a Film. One Child's things live together.
     */
    list: childProcedure.query(async ({ ctx }) => {
        const [books, films] = await Promise.all([
            shelfBooks(ctx.db, ctx.storage, ctx.child.id),
            shelfFilms(ctx.db, ctx.storage, ctx.child.id),
        ]);
        return [
            ...books.map((entry) => ({ kind: "book" as const, ...entry })),
            ...films.map((entry) => ({ kind: "film" as const, ...entry })),
        ].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    }),

    /**
     * Record one read of a Book (W6 calls this when a Book is opened).
     * Inserts a tally row — never an update to the Book itself.
     */
    recordReread: childProcedure
        .input(z.object({ bookId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const rows = await ctx.db
                .select({ id: book.id })
                .from(book)
                .where(
                    and(
                        eq(book.id, input.bookId),
                        eq(book.childId, ctx.child.id),
                    ),
                )
                .limit(1);
            if (!rows[0]) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Book not found",
                });
            }
            await ctx.db.insert(bookRead).values({ bookId: input.bookId });
            const tally = await ctx.db
                .select({ rereadCount: count(bookRead.id) })
                .from(bookRead)
                .where(eq(bookRead.bookId, input.bookId));
            return { rereadCount: tally[0]?.rereadCount ?? 0 };
        }),
});
