import { NARRATION_VOICES } from "@bramble/ai/voices";
import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import { edition, READ_ALONG } from "@bramble/db/schema/edition";
import { and, eq } from "drizzle-orm";

/**
 * The Read-Along (SM7, ADR 0014): an Edition of a finalised Book, the Book
 * read aloud as a video in one Voice. What a Film was before Films moved.
 *
 * One per Book and Voice. Where a Read-Along stands is read, never stored:
 * a made one is its `edition` row (never updated); one being made is the
 * non-terminal progress on its channel; one that failed left no row and a
 * terminal failure on its channel, and may be asked for again.
 */

export type ReadAlongView =
    | {
          voice: string;
          status: "ready";
          editionId: string;
          durationSeconds: number | null;
      }
    | { voice: string; status: "rendering"; jobId: string }
    | {
          voice: string;
          status: "failed";
          jobId: string;
          reason: string;
          /** When it failed: a new request is a new attempt after this. */
          failedAt: number;
      }
    | { voice: string; status: "none"; jobId: string };

/**
 * What a Read-Along's charge is against in the Credit ledger (SM14): one
 * Book in one Voice, so a failure in one Voice refunds only that Voice.
 */
const SUBJECT_PREFIX = "read-along:";

export function readAlongSubject(bookId: string, voice: string): string {
    return `${SUBJECT_PREFIX}${bookId}:${voice}`;
}

/** The Book and Voice a ledger subject names, or null for another subject. */
export function readAlongOfSubject(
    subjectId: string,
): { bookId: string; voice: string } | null {
    if (!subjectId.startsWith(SUBJECT_PREFIX)) return null;
    const rest = subjectId.slice(SUBJECT_PREFIX.length);
    const split = rest.lastIndexOf(":");
    if (split <= 0) return null;
    return { bookId: rest.slice(0, split), voice: rest.slice(split + 1) };
}

/** The progress channel one Book's Read-Along in one Voice reports on. */
export function readAlongChannel(bookId: string, voice: string): string {
    return `read-along-${bookId}-${voice}`;
}

/**
 * Where a Read-Along's frames, Narration and mp4 live: the private bucket,
 * under the Child's Edition prefix, which the per-Child purge walks.
 */
export function readAlongLocation(
    childId: string,
    bookId: string,
    voice: string,
    purpose: string,
) {
    return {
        entityType: "edition",
        tenantId: childId,
        entityId: bookId,
        purpose: `read-along-${voice}-${purpose}`,
    };
}

/** The made Read-Along of a Book in a Voice, or null. */
export async function madeReadAlong(
    db: Database,
    bookId: string,
    voice: string,
) {
    const [row] = await db
        .select()
        .from(edition)
        .where(
            and(
                eq(edition.bookId, bookId),
                eq(edition.medium, READ_ALONG),
                eq(edition.voice, voice),
            ),
        )
        .limit(1);
    return row ?? null;
}

/** Where one Book's Read-Along in one Voice stands. */
export async function readAlongState(
    db: Database,
    cache: Cache,
    bookId: string,
    voice: string,
): Promise<ReadAlongView> {
    const made = await madeReadAlong(db, bookId, voice);
    if (made) {
        return {
            voice,
            status: "ready",
            editionId: made.id,
            durationSeconds: made.durationSeconds,
        };
    }
    const jobId = readAlongChannel(bookId, voice);
    const progress = await cache.readProgress(jobId);
    if (!progress) return { voice, status: "none", jobId };
    if (!progress.terminal) return { voice, status: "rendering", jobId };
    // A terminal event with no row is a failure: success writes the row
    // before it says so.
    return {
        voice,
        status: "failed",
        jobId,
        reason: progress.message ?? "The Read-Along could not be made.",
        failedAt: progress.at,
    };
}

/** Every stock Voice's Read-Along of one Book, in the Voices' order. */
export function readAlongsOf(db: Database, cache: Cache, bookId: string) {
    return Promise.all(
        NARRATION_VOICES.map((voice) =>
            readAlongState(db, cache, bookId, voice.id),
        ),
    );
}
