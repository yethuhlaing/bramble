import { story } from "@bramble/db/schema/story";
import {
    type EventPayload,
    type GenerationConcurrency,
    type StepRunner,
} from "@bramble/jobs";
import { eq } from "drizzle-orm";

import { refundAllOn } from "../credits";
import { describeFailure, logFailure } from "../failure";
import {
    recordGenerationEvent,
    type GenerationOutcome,
} from "../generation-events";
import { notifyFilm } from "../notify";
import {
    PROGRESS_TTL_SECONDS,
    generateStoryContent,
    generationLimits,
    nonRetryingStep,
    type GenerateStoryServices,
    type LoadedStory,
} from "./generateStory";
import { GateRejectedError } from "./writePage";

/**
 * Drawing a Film's Storyboard (SM17, ADR 0014).
 *
 * A Film Story is written and drawn by the same steps as a Book — plan,
 * Pages, Parent Letter, illustrations, Cover, the gates — with each Page a
 * Shot: short words, a still with no Text Well, a Motion Note. Then it
 * stops: the Story waits at Storyboard for the Guardian, who sees every
 * still before any animation is paid for. Nothing here speaks or animates.
 *
 * A failure on Bramble's side refunds the Storyboard charge in the same
 * transaction that marks the Story failed.
 */

/** The progress stages a Film reports under, in order, across both jobs. */
export const FILM_STAGES = {
    writing: "writing",
    drawing: "drawing",
    narrating: "narrating",
    animating: "animating",
    filming: "filming",
} as const;

/**
 * Where a Film's assets live: the private bucket, under the Child's prefix
 * (`film/<childId>/<storyId>/<purpose>/…`), which the per-Child purge walks.
 */
export function filmLocation(
    childId: string,
    storyId: string,
    purpose: string,
) {
    return {
        entityType: "film",
        tenantId: childId,
        entityId: storyId,
        purpose,
    };
}

export async function runGenerateFilm(
    services: GenerateStoryServices,
    payload: EventPayload<"film/generate">,
    runnerStep: StepRunner,
    concurrency: number | GenerationConcurrency,
): Promise<{ storyId: string; status: "storyboard" | "failed" }> {
    const { db, cache } = services;
    const { storyId, requestId } = payload;
    const step = nonRetryingStep(runnerStep);

    let loaded: LoadedStory | undefined;
    /** One audit row per drawing, success or failure (S15). */
    const audit = (outcome: GenerationOutcome, outputs?: unknown) =>
        loaded
            ? recordGenerationEvent(db, {
                  requestId,
                  childId: loaded.childId,
                  kind: "film",
                  skeletonVersionId: loaded.skeletonVersionId,
                  inputs: { storyId },
                  outputs,
                  outcome,
              })
            : Promise.resolve(null);

    try {
        const { plan, progress } = await generateStoryContent(
            services,
            payload,
            step,
            generationLimits(concurrency),
            {
                stages: {
                    text: FILM_STAGES.writing,
                    image: FILM_STAGES.drawing,
                },
                onLoaded: (found) => void (loaded = found),
            },
        );

        // Every Shot has its words, its still and its Motion Note: the
        // Story waits at Storyboard.
        await step.run("storyboard", async () => {
            await db
                .update(story)
                .set({ status: "storyboard" })
                .where(eq(story.id, storyId));
            await audit("succeeded", { shotCount: plan.pageCount });
            await cache.publishProgress(
                storyId,
                {
                    state: "completed",
                    ratio: 1,
                    terminal: true,
                    data: progress,
                },
                PROGRESS_TTL_SECONDS,
            );
        });
        return { storyId, status: "storyboard" };
    } catch (error) {
        const refused = error instanceof GateRejectedError;
        const failure = describeFailure(error);
        logFailure("film/generate", { requestId, storyId }, failure);

        await step.run("mark-failed", async () => {
            await refundAllOn(db, storyId, [
                db
                    .update(story)
                    .set({
                        status: "failed",
                        failureReason: failure.reason,
                        failureCode: failure.code,
                    })
                    .where(eq(story.id, storyId)),
            ]);
            await audit(refused ? "refused" : "failed", {
                code: failure.code,
                detail: failure.detail,
            });
            await cache.publishProgress(
                storyId,
                {
                    state: "failed",
                    ratio: null,
                    message: failure.reason,
                    terminal: true,
                },
                PROGRESS_TTL_SECONDS,
            );
        });
        // A Film that failed says so by email, once, from its own step
        // after the failure is recorded (FM7).
        if (services.notify) {
            const { email, baseUrl } = services.notify;
            await step.run("notify-failed", () =>
                notifyFilm(
                    {
                        db,
                        email,
                        baseUrl,
                        onProblem: (detail) =>
                            logFailure(
                                "film/notify",
                                { requestId, storyId },
                                {
                                    reason: "The film failed; the email about it was not sent.",
                                    code: "internal",
                                    retryable: false,
                                    detail,
                                },
                            ),
                    },
                    storyId,
                    { ready: false },
                ),
            );
        }
        return { storyId, status: "failed" };
    }
}
