import { book, bookRead } from "@cartoon/db/schema/book";
import type { StorageKey } from "@cartoon/storage";
import { TRPCError } from "@trpc/server";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";

import { router } from "../index";
import { childProcedure } from "../procedures/child";

/**
 * The Child Library (S13): every Book for a Child, in chronological order —
 * the surface that makes the Series feel like a Series. Per ADR 0001 the
 * Library belongs to the Child, not to the account that paid: access is the
 * Guardianship lookup in `childProcedure`, so it survives a change of family.
 *
 * Re-reads are the retention proxy. Each open recorded via `recordReread`
 * inserts a `book_read` row (the Book row itself is immutable, ADR 0002);
 * the count a shelf row carries is the number of recorded reads.
 */

/** How long a Guardian's read of a Cover stays valid. */
const COVER_URL_TTL_SECONDS = 3600;

export const libraryRouter = router({
    /**
     * The shelf: every Book for this Child, oldest first (reading order of
     * the Series). Covers live in the PRIVATE bucket, so each row carries a
     * short-lived signed URL rather than the stored key as a location.
     */
    listForChild: childProcedure.query(async ({ ctx }) => {
        const rows = await ctx.db
            .select({
                book,
                rereadCount: count(bookRead.id),
            })
            .from(book)
            .leftJoin(bookRead, eq(bookRead.bookId, book.id))
            .where(eq(book.childId, ctx.child.id))
            .groupBy(book.id)
            .orderBy(asc(book.createdAt));

        return Promise.all(
            rows.map(async ({ book: row, rereadCount }) => ({
                id: row.id,
                title: row.content.title,
                coverUrl: row.content.coverKey
                    ? await ctx.storage.signedUrl(
                          "private",
                          row.content.coverKey as StorageKey,
                          COVER_URL_TTL_SECONDS,
                      )
                    : null,
                createdAt: row.createdAt,
                rereadCount,
            })),
        );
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
