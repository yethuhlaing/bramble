import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { book } from "./book";

/**
 * The media a Book can be rendered for at v1 (ADR 0002). Print-at-home and
 * EPUB are P1/P2; print-on-demand geometry is settled with the POD partner.
 */
export const EDITION_MEDIA = ["web", "screen_pdf", "print_pdf"] as const;
export type EditionMedium = (typeof EDITION_MEDIA)[number];

/**
 * An Edition is one rendering of a Book for one medium (ADR 0002): several
 * Editions, one Book. Rendering is idempotent from `book.content`, so a
 * failed or stale render is retried by writing a NEW row with a new storage
 * key — nothing ever updates an `edition` row or touches the Book.
 *
 * The rendered output lives in the PRIVATE bucket (it is Child content)
 * under `edition/<childId>/...` and is served by short-lived signed URL;
 * the per-Child purge (S15) walks that prefix.
 */
export const edition = pgTable("edition", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    /** Deletion cascades from `book`, which cascades from `child` (ADR 0001). */
    bookId: text("book_id")
        .notNull()
        .references(() => book.id, { onDelete: "cascade" }),
    medium: text("medium").$type<EditionMedium>().notNull(),
    /** Key of the rendered output in the PRIVATE bucket. */
    storageKey: text("storage_key").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});
