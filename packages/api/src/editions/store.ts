import type { Database } from "@bramble/db";
import { book, type BookContent } from "@bramble/db/schema/book";
import { edition, type EditionMedium } from "@bramble/db/schema/edition";
import type { Storage } from "@bramble/storage";
import { and, desc, eq } from "drizzle-orm";

import { renderPdfEdition, renderWebEdition } from "./render";

/**
 * Rendering one Edition and keeping it (S11, ADR 0002). Shared by the
 * router (a Guardian asking for one) and the job that renders every Edition
 * the moment a Story is finalised, so the two never drift.
 *
 * Idempotent from `book.content`: each call writes a NEW row and a NEW
 * content-addressed key; nothing ever updates an `edition` row or touches
 * the Book.
 */

export type EditionServices = {
    db: Database;
    storage: Storage;
};

export type BookRow = typeof book.$inferSelect;

export async function renderAndStoreEdition(
    { db, storage }: EditionServices,
    found: BookRow,
    medium: EditionMedium,
    options: { watermark: boolean },
): Promise<typeof edition.$inferSelect> {
    const content = found.content as BookContent;
    const rendered =
        medium === "web"
            ? {
                  body: new TextEncoder().encode(
                      JSON.stringify(renderWebEdition(content, options)),
                  ),
                  extension: "json",
                  contentType: "application/json",
              }
            : {
                  body: await renderPdfEdition(storage, content, {
                      ...options,
                      medium,
                  }),
                  extension: "pdf",
                  contentType: "application/pdf",
              };

    const stored = await storage.put(
        "private",
        {
            entityType: "edition",
            tenantId: found.childId,
            entityId: found.id,
            purpose: medium,
        },
        rendered.extension,
        rendered.body,
        { contentType: rendered.contentType },
    );

    const [row] = await db
        .insert(edition)
        .values({
            bookId: found.id,
            medium,
            storageKey: stored.key,
        })
        .returning();
    if (!row) {
        throw new Error("Edition row was not written");
    }
    return row;
}

/** The newest Edition of a Book for a medium, or null when none was rendered. */
export async function latestEdition(
    db: Database,
    bookId: string,
    medium: EditionMedium,
): Promise<typeof edition.$inferSelect | null> {
    const rows = await db
        .select()
        .from(edition)
        .where(and(eq(edition.bookId, bookId), eq(edition.medium, medium)))
        .orderBy(desc(edition.createdAt))
        .limit(1);
    return rows[0] ?? null;
}

/**
 * The newest Edition, rendered now if there is none (ADR 0012): a Book made
 * before Editions were rendered at Finalise gets its Edition the first time
 * anyone opens or downloads it, through the same code the job runs.
 */
export async function ensureEdition(
    services: EditionServices,
    found: BookRow,
    medium: EditionMedium,
    options: { watermark: boolean },
): Promise<typeof edition.$inferSelect> {
    return (
        (await latestEdition(services.db, found.id, medium)) ??
        renderAndStoreEdition(services, found, medium, options)
    );
}
