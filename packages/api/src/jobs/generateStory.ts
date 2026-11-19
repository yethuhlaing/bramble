import type { Ai } from "@cartoon/ai";
import type { Cache } from "@cartoon/cache";
import type { Database } from "@cartoon/db";
import { page, story } from "@cartoon/db/schema/story";
import { fanOut, type EventPayload, type StepRunner } from "@cartoon/jobs";
import {
    buildPagePlan,
    parseSkeleton,
    renderPageText,
    type EngineProfile,
    type IntakeAnswers,
    type PagePlan,
} from "@cartoon/story";
import { eq } from "drizzle-orm";
import { z } from "zod";

/** Job progress outlives the run by enough margin for a client to reconnect. */
const PROGRESS_TTL_SECONDS = 60 * 60;

/** What the job needs. Injected, so the fake runner exercises this code. */
export type GenerateStoryServices = {
    db: Database;
    ai: Ai;
    cache: Cache;
};

/**
 * The Story generation job (S4).
 *
 * The engine (pure, @cartoon/story) owns the plan: Beat order, Variant
 * choice, variable interpolation. One Page's text is one model call and one
 * step, per F4's granularity rule; progress is published per step under the
 * Story id, so the Guardian's SSE stream never appears stalled.
 *
 * A failure marks the Story `failed` with a Guardian-facing reason and a
 * terminal progress event, and the job returns normally: the failure is a
 * recorded outcome, not an unhandled crash. Nothing is charged — no charge
 * logic exists yet.
 */
export async function runGenerateStory(
    services: GenerateStoryServices,
    payload: EventPayload<"story/generate">,
    step: StepRunner,
    concurrency: number,
): Promise<{ storyId: string; status: "ready_for_review" | "failed" }> {
    const { db, ai, cache } = services;
    const { storyId, requestId } = payload;

    try {
        const loaded = (await step.run("load", async () => {
            const row = await db.query.story.findFirst({
                where: { id: storyId },
                with: { skeletonVersion: true, profileVersion: true },
            });
            if (!row || !row.skeletonVersion || !row.profileVersion) {
                throw new Error(`Story ${storyId} not found`);
            }
            await cache.publishProgress(
                storyId,
                { state: "started", ratio: 0, terminal: false },
                PROGRESS_TTL_SECONDS,
            );
            return {
                skeleton: row.skeletonVersion.content,
                profile: {
                    name: row.profileVersion.name,
                    pronouns: row.profileVersion.pronouns,
                    ageBand: row.profileVersion.ageBand,
                    familyStructure: row.profileVersion.familyStructure,
                    worldDetails: row.profileVersion.worldDetails,
                } as EngineProfile,
                intake: row.intakeAnswers as IntakeAnswers,
            };
        })) as {
            skeleton: unknown;
            profile: EngineProfile;
            intake: IntakeAnswers;
        };

        // Pure and deterministic, so safe outside a step: every invocation
        // recomputes the identical plan from the pinned inputs.
        const plan: PagePlan = buildPagePlan(
            parseSkeleton(loaded.skeleton),
            loaded.profile,
            loaded.intake,
        );

        // One Page's text = one model call = one step.
        await fanOut(
            step,
            plan.pages,
            { concurrency, stepId: (p) => `page-${p.pageNumber}` },
            async (planned) => {
                const schema = z.object(
                    Object.fromEntries(
                        planned.slots.map((slot) => [
                            slot.name,
                            z.string().min(1),
                        ]),
                    ),
                );
                const { value } = await ai.text.generate(
                    {
                        role: "text.bulk",
                        schema,
                        prompt: planned.prompt,
                    },
                    { requestId },
                );
                const text = renderPageText(planned, value);
                await db.insert(page).values({
                    storyId,
                    pageNumber: planned.pageNumber,
                    beatId: planned.beatId,
                    variantId: planned.variantId,
                    text,
                });
                await cache.publishProgress(
                    storyId,
                    {
                        state: "working",
                        ratio: planned.pageNumber / plan.pageCount,
                        message: `page ${planned.pageNumber} of ${plan.pageCount}`,
                        terminal: false,
                    },
                    PROGRESS_TTL_SECONDS,
                );
                return planned.pageNumber;
            },
        );

        await step.run("finish", async () => {
            await db
                .update(story)
                .set({ status: "ready_for_review" })
                .where(eq(story.id, storyId));
            await cache.publishProgress(
                storyId,
                { state: "completed", ratio: 1, terminal: true },
                PROGRESS_TTL_SECONDS,
            );
        });

        return { storyId, status: "ready_for_review" };
    } catch (error) {
        const reason =
            error instanceof Error
                ? error.message
                : "Story generation failed";
        await step.run("mark-failed", async () => {
            await db
                .update(story)
                .set({ status: "failed", failureReason: reason })
                .where(eq(story.id, storyId));
            await cache.publishProgress(
                storyId,
                {
                    state: "failed",
                    ratio: null,
                    message: reason,
                    terminal: true,
                },
                PROGRESS_TTL_SECONDS,
            );
        });
        return { storyId, status: "failed" };
    }
}
