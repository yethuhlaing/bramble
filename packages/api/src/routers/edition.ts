import type { Database } from "@bramble/db";
import { book } from "@bramble/db/schema/book";
import { edition, EDITION_MEDIA } from "@bramble/db/schema/edition";
import type { Storage, StorageKey } from "@bramble/storage";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import type { WebEditionPayload } from "../editions/render";
import {
    ensureEdition,
    latestEdition,
    renderAndStoreEdition,
} from "../editions/store";
import { router } from "../index";
import { childProcedure } from "../procedures/child";
import { resolveTier } from "../tier";

/**
 * Editions (S11, ADR 0002; ADR 0012): rendering a Book for a medium
 * produces an Edition; several Editions, one Book. Rendering reads
 * `book.content` only, so a failed render is retried by calling `render`
 * again — a NEW row and key every time, and the Book (and its finalised
 * Story) stay untouched.
 *
 * Since ADR 0012 a Finalise renders the web Edition and the screen PDF by
 * job, so a Book is readable and downloadable without anyone asking. A Book
 * made before that, or one whose job failed, gets its Edition the first
 * time it is opened or downloaded: `web` and `download` render lazily
 * through the same code the job runs.
 *
 * Rendered output is Child content: PRIVATE bucket, short-lived signed URL.
 * S12 turns `watermark` on for free-tier Books (ADR 0004).
 */

/**
 * How long a signed link to Child content lives: an Edition's, and a
 * Film's (FM7), which is served exactly as an Edition is.
 */
export const EDITION_URL_TTL_SECONDS = 15 * 60;

/** Signs a private-bucket key for a short-lived read, null passing through. */
export async function signArt(
    storage: Storage,
    key: string | null,
): Promise<string | null> {
    return key
        ? storage.signedUrl(
              "private",
              key as StorageKey,
              EDITION_URL_TTL_SECONDS,
          )
        : null;
}

export async function getBookOrThrow(
    db: Database,
    bookId: string,
    childId: string,
) {
    const rows = await db
        .select()
        .from(book)
        .where(and(eq(book.id, bookId), eq(book.childId, childId)))
        .limit(1);
    const found = rows[0];
    if (!found) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Book not found" });
    }
    return found;
}

/** A file name a Guardian will recognise in their downloads folder. */
export function downloadFileName(
    title: string | null,
    extension: "pdf" | "mp4" = "pdf",
): string {
    const base = (title ?? "story")
        .normalize("NFKD")
        .replace(/[^\w\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .slice(0, 60);
    return `${base.length > 0 ? base : "story"}.${extension}`;
}

export const editionRouter = router({
    /**
     * Renders one Edition of a Book. Idempotent from `book.content`: call it
     * again after a failure or to re-render; each call writes a new row.
     */
    render: childProcedure
        .input(
            z.object({
                bookId: z.string().min(1),
                medium: z.enum(EDITION_MEDIA),
                watermark: z.boolean().default(false),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const found = await getBookOrThrow(
                ctx.db,
                input.bookId,
                ctx.child.id,
            );
            // A free-tier Book is ALWAYS watermarked (S12, ADR 0004); a paid
            // Guardian renders clean unless a watermark was asked for.
            const tier = await resolveTier(ctx);
            const watermark = tier === "free" ? true : input.watermark;

            const row = await renderAndStoreEdition(
                { db: ctx.db, storage: ctx.storage },
                found,
                input.medium,
                { watermark },
            );
            return {
                ...row,
                watermark,
                url: await signArt(ctx.storage, row.storageKey),
            };
        }),

    /** One Edition with a short-lived signed URL to its rendered output. */
    get: childProcedure
        .input(z.object({ editionId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const rows = await ctx.db
                .select({ edition })
                .from(edition)
                .innerJoin(book, eq(edition.bookId, book.id))
                .where(
                    and(
                        eq(edition.id, input.editionId),
                        eq(book.childId, ctx.child.id),
                    ),
                )
                .limit(1);
            const found = rows[0]?.edition;
            if (!found) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Edition not found",
                });
            }
            return {
                ...found,
                url: await signArt(ctx.storage, found.storageKey),
            };
        }),

    /**
     * Which Editions a Book has. The shelf and the reader read this to
     * decide whether a download is instant or will take a moment.
     */
    status: childProcedure
        .input(z.object({ bookId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            await getBookOrThrow(ctx.db, input.bookId, ctx.child.id);
            const have = await Promise.all(
                EDITION_MEDIA.map(async (medium) => [
                    medium,
                    (await latestEdition(ctx.db, input.bookId, medium)) !==
                        null,
                ]),
            );
            return Object.fromEntries(have) as Record<
                (typeof EDITION_MEDIA)[number],
                boolean
            >;
        }),

    /**
     * The screen PDF, as a short-lived signed URL to save or open (ADR
     * 0012). Rendered now if the Finalise job has not got to it yet, or
     * failed, so the button always ends in a file. A free-tier Book's PDF
     * is complete and watermarked (ADR 0004), never withheld.
     */
    download: childProcedure
        .input(z.object({ bookId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const found = await getBookOrThrow(
                ctx.db,
                input.bookId,
                ctx.child.id,
            );
            const watermark = (await resolveTier(ctx)) === "free";
            const row = await ensureEdition(
                { db: ctx.db, storage: ctx.storage },
                found,
                "screen_pdf",
                { watermark },
            );
            return {
                editionId: row.id,
                url: await signArt(ctx.storage, row.storageKey),
                fileName: downloadFileName(found.content.title),
                expiresInSeconds: EDITION_URL_TTL_SECONDS,
            };
        }),

    /**
     * The latest web Edition of a Book, as the payload the browser reader
     * consumes (W5/W6): pages in reading order with SHORT-LIVED signed art
     * URLs. The stored keys never leave the server as fetchable locations.
     *
     * Rendered on the spot when none exists yet — a cache fill, not an
     * edit: the Book is read, never written.
     */
    web: childProcedure
        .input(z.object({ bookId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const found = await getBookOrThrow(
                ctx.db,
                input.bookId,
                ctx.child.id,
            );
            const watermark = (await resolveTier(ctx)) === "free";
            const row = await ensureEdition(
                { db: ctx.db, storage: ctx.storage },
                found,
                "web",
                { watermark },
            );
            const stored = await ctx.storage.get(
                "private",
                row.storageKey as StorageKey,
            );
            if (!stored) {
                throw new TRPCError({
                    code: "INTERNAL_SERVER_ERROR",
                    message:
                        "The web Edition's payload is missing: render it again",
                });
            }
            const payload = JSON.parse(
                new TextDecoder().decode(stored.body),
            ) as WebEditionPayload;
            return {
                editionId: row.id,
                bookId: row.bookId,
                createdAt: row.createdAt,
                version: payload.version,
                watermark: payload.watermark,
                title: payload.title,
                dedication: payload.dedication,
                parentLetter: payload.parentLetter,
                // A payload written before Formats existed is portrait.
                format: payload.format ?? "portrait",
                coverUrl: await signArt(ctx.storage, payload.coverKey),
                pages: await Promise.all(
                    payload.pages.map(async (p) => ({
                        pageNumber: p.pageNumber,
                        text: p.text,
                        artUrl: await signArt(ctx.storage, p.artKey),
                        textPlacement: p.textPlacement ?? "bottom",
                    })),
                ),
            };
        }),
});
