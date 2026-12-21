import { sql } from "drizzle-orm";
import {
    pgTable,
    real,
    text,
    timestamp,
    uniqueIndex,
} from "drizzle-orm/pg-core";

import { book } from "./book";

/**
 * The media a Book is rendered for from its content alone (ADR 0002).
 * Print-at-home and EPUB are P1/P2; print-on-demand geometry is settled
 * with the POD partner.
 */
export const EDITION_MEDIA = ["web", "screen_pdf", "print_pdf"] as const;
export type EditionMedium = (typeof EDITION_MEDIA)[number];

/**
 * A Read-Along (SM7, ADR 0014): the Book read aloud as a video, in one
 * Voice. Its own kind beside the media above because it is not a function
 * of the Book alone — it is asked for, in a Voice, and made by a job.
 */
export const READ_ALONG = "read_along" as const;
export type EditionKind = EditionMedium | typeof READ_ALONG;

/**
 * An Edition is one rendering of a Book (ADR 0002): several Editions, one
 * Book. Rendering is idempotent from `book.content`, so a failed or stale
 * render is retried by writing a NEW row with a new storage key — nothing
 * ever updates an `edition` row or touches the Book.
 *
 * The rendered output lives in the PRIVATE bucket (it is Child content)
 * under `edition/<childId>/...` and is served by short-lived signed URL;
 * the per-Child purge (S15) walks that prefix.
 */
export const edition = pgTable(
    "edition",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        /** Deletion cascades from `book`, which cascades from `child` (ADR 0001). */
        bookId: text("book_id")
            .notNull()
            .references(() => book.id, { onDelete: "cascade" }),
        medium: text("medium").$type<EditionKind>().notNull(),
        /** Key of the rendered output in the PRIVATE bucket. */
        storageKey: text("storage_key").notNull(),
        /** The Voice a Read-Along is read in; null on every other kind. */
        voice: text("voice"),
        /** A Read-Along's length, measured from the mp4; null otherwise. */
        durationSeconds: real("duration_seconds"),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [
        // One Read-Along per Book and Voice: asking again in the same
        // Voice is the one already made.
        uniqueIndex("edition_read_along_voice_idx")
            .on(table.bookId, table.voice)
            .where(sql`${table.medium} = 'read_along'`),
    ],
);
