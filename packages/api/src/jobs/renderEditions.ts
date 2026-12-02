import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import { book } from "@bramble/db/schema/book";
import { EDITION_MEDIA, type EditionMedium } from "@bramble/db/schema/edition";
import type { EventPayload, StepRunner } from "@bramble/jobs";
import type { Storage } from "@bramble/storage";
import { and, eq } from "drizzle-orm";

import { renderAndStoreEdition } from "../editions/store";
import { describeFailure, logFailure } from "../failure";

/** Progress outlives the run by enough margin for a reader to reconnect. */
const PROGRESS_TTL_SECONDS = 60 * 60;

/**
 * The Editions a Finalise renders without being asked (ADR 0012): the web
 * Edition the reader opens, and the screen PDF a Guardian downloads. The
 * print PDF waits for the POD partner and is rendered on request.
 */
export const EDITIONS_AT_FINALISE = [
    "web",
    "screen_pdf",
] as const satisfies readonly EditionMedium[];

export type RenderEditionsServices = {
    db: Database;
    storage: Storage;
    cache: Cache;
};

/**
 * Renders a Book's Editions, one step each, in parallel (S11, ADR 0012).
 *
 * Each Edition is its own step so a failed PDF render retries alone while
 * the web Edition is already readable. A re-run writes new rows and keys:
 * nothing here updates anything, which is what makes it safe to run twice.
 * Progress is published under the Book id so the reader and the download
 * button can wait on it rather than poll the row.
 */
export async function runRenderEditions(
    services: RenderEditionsServices,
    payload: EventPayload<"book/render-editions">,
    step: StepRunner,
): Promise<{ bookId: string; rendered: EditionMedium[] }> {
    const { db, cache } = services;
    const { bookId, childId, requestId, watermark } = payload;
    const options = { watermark };

    const [found] = await db
        .select()
        .from(book)
        .where(and(eq(book.id, bookId), eq(book.childId, childId)))
        .limit(1);
    if (!found) {
        throw new Error(`Book ${bookId} not found`);
    }

    await cache.publishProgress(
        bookId,
        { state: "started", ratio: 0, terminal: false },
        PROGRESS_TTL_SECONDS,
    );

    const outcomes = await Promise.allSettled(
        EDITIONS_AT_FINALISE.map((medium) =>
            step.run(`edition-${medium}`, async () => {
                const row = await renderAndStoreEdition(
                    services,
                    found,
                    medium,
                    options,
                );
                await cache.publishProgress(
                    bookId,
                    {
                        state: "working",
                        ratio: null,
                        message: medium,
                        terminal: false,
                    },
                    PROGRESS_TTL_SECONDS,
                );
                return row.id;
            }),
        ),
    );

    const rendered = EDITIONS_AT_FINALISE.filter(
        (_, index) => outcomes[index]?.status === "fulfilled",
    );
    const failed = outcomes.find(
        (outcome): outcome is PromiseRejectedResult =>
            outcome.status === "rejected",
    );
    if (failed) {
        logFailure(
            "book/render-editions",
            { requestId, bookId },
            describeFailure(failed.reason),
        );
    }

    await step.run("finish", () =>
        cache.publishProgress(
            bookId,
            {
                state: failed ? "failed" : "completed",
                ratio: failed ? null : 1,
                message: failed
                    ? "One of the Editions could not be made; opening the Book will try again."
                    : undefined,
                terminal: true,
            },
            PROGRESS_TTL_SECONDS,
        ),
    );

    if (failed) throw failed.reason;
    return { bookId, rendered: [...rendered] };
}

/** Every medium a Book can be rendered for, re-exported for callers of the job. */
export const ALL_EDITION_MEDIA = EDITION_MEDIA;
