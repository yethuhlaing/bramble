import { NARRATION_VOICES, narrationVoice } from "@bramble/ai/voices";
import type { Database } from "@bramble/db";
import { book } from "@bramble/db/schema/book";
import { edition, READ_ALONG } from "@bramble/db/schema/edition";
import { story } from "@bramble/db/schema/story";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { attemptOn, quote, spend } from "../credits";
import { priceOf, readAlongProduct } from "../credits/prices";
import { router } from "../index";
import { childProcedure } from "../procedures/child";
import {
    readAlongChannel,
    readAlongsOf,
    readAlongState,
    readAlongSubject,
} from "../read-along";
import { PROGRESS_TTL_SECONDS } from "../jobs/generateStory";
import { resolveTier } from "../tier";
import {
    downloadFileName,
    EDITION_URL_TTL_SECONDS,
    getBookOrThrow,
    signArt,
} from "./edition";

/**
 * Read-Alongs (SM7, ADR 0014): a finalised Book read aloud as a video, in
 * a Voice the Guardian picks when asking — an Edition beside the screen PDF
 * and the print PDF.
 *
 * Only a Book can have one: a Story that is not finalised has no Book, and
 * a Film Story never does, so both are NOT_FOUND here as any other Book
 * not on this shelf is. One per Book and Voice; asking again in the same
 * Voice returns the one made, or the one being made.
 *
 * Authority is the Guardianship lookup in `childProcedure` (ADR 0001).
 */

/** The product a Book's Read-Along is charged as: by the Book's kind. */
async function readAlongProductOf(
    db: Database,
    found: typeof book.$inferSelect,
) {
    const [row] = await db
        .select({ blueprint: story.blueprint })
        .from(story)
        .where(eq(story.id, found.storyId))
        .limit(1);
    return readAlongProduct(row?.blueprint?.kind === "full" ? "full" : "short");
}

const voiceSchema = z
    .string()
    .min(1)
    .refine((id) => narrationVoice(id) !== null, {
        message: "That Voice is not one a Read-Along can be read in",
    });

export const readAlongRouter = router({
    /**
     * Every stock Voice's Read-Along of this Book: made, being made, failed
     * or not asked for. What the Book's page draws, and the same answer
     * after leaving and coming back. With what one costs and what the
     * Guardian has (SM14), shown before they confirm.
     */
    forBook: childProcedure
        .input(z.object({ bookId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const found = await getBookOrThrow(
                ctx.db,
                input.bookId,
                ctx.child.id,
            );
            return {
                voices: NARRATION_VOICES,
                readAlongs: await readAlongsOf(ctx.db, ctx.cache, found.id),
                cost: await quote(
                    ctx.db,
                    ctx.session.user.id,
                    await readAlongProductOf(ctx.db, found),
                ),
            };
        }),

    /**
     * Asks for a Read-Along in a Voice. A Voice that already has one, or
     * one on the way, is answered with it and nothing new is made or
     * charged; a failed one is made again, and charged again.
     *
     * The charge (SM14): the Read-Along's price for the Book's kind, spent
     * before any work, so a request without the Credits is refused with
     * the price, the balance and the shortfall, and nothing is made. The
     * spend is the request's acceptance. Keyed by the Book, the Voice and
     * the attempt: a failed render refunds it (in the job), and the next
     * request is the next attempt; a charge not given back is still the
     * current attempt's, so asking again pays nothing twice.
     *
     * The watermark is the Guardian's tier now (SM12), frozen onto the
     * job: a Read-Along made after buying Credits is clean.
     */
    request: childProcedure
        .input(z.object({ bookId: z.string().min(1), voice: voiceSchema }))
        .mutation(async ({ ctx, input }) => {
            const found = await getBookOrThrow(
                ctx.db,
                input.bookId,
                ctx.child.id,
            );
            const current = await readAlongState(
                ctx.db,
                ctx.cache,
                found.id,
                input.voice,
            );
            if (current.status === "ready" || current.status === "rendering") {
                return current;
            }

            const product = await readAlongProductOf(ctx.db, found);
            const subjectId = readAlongSubject(found.id, input.voice);
            const attempt = await attemptOn(ctx.db, subjectId);
            await spend(ctx.db, {
                holderId: ctx.session.user.id,
                product,
                credits: priceOf(product),
                subjectId,
                key: `read-along:${found.id}:${input.voice}:${attempt}`,
            });

            // Said on the channel before the job is published, so a second
            // ask in the meantime finds it on its way.
            await ctx.cache.publishProgress(
                readAlongChannel(found.id, input.voice),
                {
                    state: "queued",
                    ratio: 0,
                    message: "waiting to start",
                    terminal: false,
                },
                PROGRESS_TTL_SECONDS,
            );
            const watermark = (await resolveTier(ctx)) === "free";
            await ctx.jobs.publish(
                "book/read-along",
                {
                    bookId: found.id,
                    childId: ctx.child.id,
                    voice: input.voice,
                    watermark,
                },
                {
                    requestId: ctx.requestId,
                    // One job per paid attempt: a double-click inside one
                    // attempt is suppressed, a retry after a failure is not.
                    idempotencyKey: `read-along-${found.id}-${input.voice}-${attempt}`,
                },
            );
            return readAlongState(ctx.db, ctx.cache, found.id, input.voice);
        }),

    /**
     * A short-lived link to a made Read-Along's mp4, for the player and the
     * download button: an Edition's lifetime, like every Edition.
     */
    signedUrl: childProcedure
        .input(z.object({ editionId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const [found] = await ctx.db
                .select({ edition, title: book.content })
                .from(edition)
                .innerJoin(book, eq(edition.bookId, book.id))
                .where(
                    and(
                        eq(edition.id, input.editionId),
                        eq(edition.medium, READ_ALONG),
                        eq(book.childId, ctx.child.id),
                    ),
                )
                .limit(1);
            if (!found) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Read-Along not found",
                });
            }
            const voice = narrationVoice(found.edition.voice ?? "");
            return {
                url: (await signArt(ctx.storage, found.edition.storageKey))!,
                fileName: downloadFileName(
                    `${found.title.title ?? "story"} read by ${voice?.name ?? "a reader"}`,
                    "mp4",
                ),
                expiresInSeconds: EDITION_URL_TTL_SECONDS,
            };
        }),
});
