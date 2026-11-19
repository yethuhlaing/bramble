import type { Database } from "@cartoon/db";
import { profileVersion } from "@cartoon/db/schema/child";
import type { StorageKey } from "@cartoon/storage";
import {
    page,
    scenario,
    skeletonVersion,
    story,
    type StoryIntakeAnswers,
} from "@cartoon/db/schema/story";
import {
    buildPagePlan,
    EngineError,
    intakeQuestionsSchema,
    parseSkeleton,
    parentLetterSchema,
    skeletonKindSchema,
    validateIntakeAnswers,
    type EngineProfile,
} from "@cartoon/story";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { illustratePage } from "../jobs/illustrateStory";
import { childProcedure } from "../procedures/child";
import { router } from "../index";

/**
 * The Story surface (S4). Access is the Guardianship lookup in
 * `childProcedure` (ADR 0001); every Story read or write is scoped to
 * `ctx.child`. A Story pins `skeleton_version_id` and `profile_version_id`
 * at creation (ADR 0002): a later Profile edit never alters it.
 */

/** How long a Guardian's read of a Page's art or the Cover stays valid. */
const ART_URL_TTL_SECONDS = 3600;

async function getStoryOrThrow(db: Database, storyId: string, childId: string) {
    const [row] = await db
        .select()
        .from(story)
        .where(and(eq(story.id, storyId), eq(story.childId, childId)))
        .limit(1);
    if (!row) {
        // NOT_FOUND, never FORBIDDEN: confirming existence is itself a leak.
        throw new TRPCError({ code: "NOT_FOUND", message: "Story not found" });
    }
    return row;
}

/** Parses, validates and returns the answers, or throws BAD_REQUEST (S3). */
function validateAnswersOrThrow(
    questions: unknown,
    answers: Record<string, unknown>,
): StoryIntakeAnswers {
    const parsedQuestions = intakeQuestionsSchema.safeParse(questions);
    if (!parsedQuestions.success) {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "This Scenario has no Intake questions authored yet",
        });
    }
    const result = validateIntakeAnswers(parsedQuestions.data, answers);
    if (!result.ok) {
        throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Invalid Intake answers: ${result.errors
                .map((e) => `${e.key}: ${e.message}`)
                .join("; ")}`,
        });
    }
    return result.answers;
}

export const storyRouter = router({
    /**
     * Creates a Story in `draft`: validates the Intake answers against the
     * Scenario's questions, resolves the live Skeleton version of the asked
     * kind, pins the Child's current Profile Version, and dry-runs the page
     * plan so an unsatisfiable Skeleton fails here, not mid-generation.
     */
    start: childProcedure
        .input(
            z.object({
                scenarioId: z.string().min(1),
                kind: skeletonKindSchema,
                intakeAnswers: z.record(z.string(), z.unknown()),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const [scenarioRow] = await ctx.db
                .select()
                .from(scenario)
                .where(eq(scenario.id, input.scenarioId))
                .limit(1);
            if (!scenarioRow) {
                throw new TRPCError({ code: "NOT_FOUND" });
            }

            const answers = validateAnswersOrThrow(
                scenarioRow.intakeQuestions,
                input.intakeAnswers,
            );

            const [version] = await ctx.db
                .select()
                .from(skeletonVersion)
                .where(
                    and(
                        eq(skeletonVersion.scenarioId, scenarioRow.id),
                        eq(skeletonVersion.kind, input.kind),
                        eq(skeletonVersion.status, "live"),
                    ),
                )
                .orderBy(desc(skeletonVersion.version))
                .limit(1);
            if (!version) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message: `This Scenario has no live ${input.kind} Skeleton`,
                });
            }

            const profileVersionId = ctx.child.currentProfileVersionId;
            if (!profileVersionId) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            const [profile] = await ctx.db
                .select()
                .from(profileVersion)
                .where(eq(profileVersion.id, profileVersionId))
                .limit(1);
            if (!profile) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }

            // Dry-run the deterministic plan: a Beat whose declared
            // variables cannot be supplied is the Guardian's problem to fix
            // now, not a background failure later.
            try {
                buildPagePlan(
                    parseSkeleton(version.content),
                    {
                        name: profile.name,
                        pronouns: profile.pronouns,
                        ageBand: profile.ageBand,
                        readingLevel: profile.readingLevel,
                        familyStructure: profile.familyStructure,
                        worldDetails: profile.worldDetails,
                    } as EngineProfile,
                    answers,
                );
            } catch (error) {
                if (error instanceof EngineError) {
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: error.message,
                    });
                }
                throw error;
            }

            const [row] = await ctx.db
                .insert(story)
                .values({
                    childId: ctx.child.id,
                    scenarioId: scenarioRow.id,
                    skeletonVersionId: version.id,
                    profileVersionId,
                    intakeAnswers: answers,
                })
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /** An answer change is allowed only before generation starts (S3). */
    updateIntakeAnswers: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                intakeAnswers: z.record(z.string(), z.unknown()),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            if (existing.status !== "draft") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "Intake answers can only change before generation starts",
                });
            }
            const [scenarioRow] = await ctx.db
                .select({ intakeQuestions: scenario.intakeQuestions })
                .from(scenario)
                .where(eq(scenario.id, existing.scenarioId))
                .limit(1);
            const answers = validateAnswersOrThrow(
                scenarioRow?.intakeQuestions,
                input.intakeAnswers,
            );
            const [row] = await ctx.db
                .update(story)
                .set({ intakeAnswers: answers })
                .where(eq(story.id, existing.id))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /**
     * Publishes the background generation job (F4) and moves the Story to
     * `generating`. The returned `jobId` is the Story id: progress streams
     * over SSE at /api/progress/[jobId] (F7).
     */
    generate: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            if (existing.status !== "draft") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: `A Story in "${existing.status}" cannot start generating`,
                });
            }

            await ctx.db
                .update(story)
                .set({ status: "generating", failureReason: null })
                .where(eq(story.id, existing.id));

            const result = await ctx.jobs.publish(
                "story/generate",
                { storyId: existing.id },
                {
                    requestId: ctx.requestId,
                    idempotencyKey: `story-generate-${existing.id}`,
                },
            );

            return { jobId: existing.id, published: result.published };
        }),

    /**
     * Edits the generated title and/or dedication (S6). Stored on the Story
     * row, so regenerating a Page (S10) can never undo the edit. Blocked
     * while generating: the job would race the edit and overwrite it.
     */
    updateTitleDedication: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                title: z.string().min(1).max(200).optional(),
                dedication: z.string().min(1).max(500).optional(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            if (input.title === undefined && input.dedication === undefined) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "Nothing to update",
                });
            }
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            if (existing.status === "generating") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "The Story is still generating",
                });
            }
            const [row] = await ctx.db
                .update(story)
                .set({
                    ...(input.title !== undefined && { title: input.title }),
                    ...(input.dedication !== undefined && {
                        dedication: input.dedication,
                    }),
                })
                .where(eq(story.id, existing.id))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /**
     * Edits the Parent Letter (S6). The shape is `parentLetterSchema`: the
     * exactly-three conversation prompts invariant holds for edits too.
     */
    updateParentLetter: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                parentLetter: parentLetterSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            if (existing.status === "generating") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "The Story is still generating",
                });
            }
            const [row] = await ctx.db
                .update(story)
                .set({ parentLetter: input.parentLetter })
                .where(eq(story.id, existing.id))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /**
     * Regenerates exactly one Page's illustration (S9). A direct call to the
     * same `illustratePage` the generation job fans out — one image call,
     * written under a NEW content-addressed key and repointed, so the old
     * object survives and no other Page (or a Guardian's text edit) is
     * touched. Allowed only while the Story is in `ready_for_review`: any
     * other state — generating, failed, or a post-review state such as being
     * finalised into a Book (S10) — is refused, unknown states included.
     */
    retryPageIllustration: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                pageNumber: z.number().int().min(1),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            if (existing.status !== "ready_for_review") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "A Page's illustration can only be regenerated while the Story is in review",
                });
            }
            const [pageRow] = await ctx.db
                .select({ id: page.id })
                .from(page)
                .where(
                    and(
                        eq(page.storyId, existing.id),
                        eq(page.pageNumber, input.pageNumber),
                    ),
                )
                .limit(1);
            if (!pageRow) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Page not found",
                });
            }

            // Count the retry first: the regeneration-rate metric measures
            // Guardian dissatisfaction, so an attempt counts even if the
            // image call then fails.
            const attempt = existing.illustrationRetryCount + 1;
            await ctx.db
                .update(story)
                .set({ illustrationRetryCount: attempt })
                .where(eq(story.id, existing.id));

            const { artKey } = await illustratePage(
                { db: ctx.db, ai: ctx.ai, storage: ctx.storage },
                {
                    storyId: existing.id,
                    pageNumber: input.pageNumber,
                    attempt,
                },
                { requestId: ctx.requestId },
            );

            return {
                artKey,
                artUrl: await ctx.storage.signedUrl(
                    "private",
                    artKey,
                    ART_URL_TTL_SECONDS,
                ),
                illustrationRetryCount: attempt,
            };
        }),

    /**
     * One Story with its Pages in order. Art lives in the PRIVATE bucket
     * (Child content), so reads go through short-lived signed URLs; the
     * stored keys themselves never leave the server as fetchable locations.
     */
    get: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            const rows = await ctx.db
                .select()
                .from(page)
                .where(eq(page.storyId, existing.id))
                .orderBy(asc(page.pageNumber));
            const signed = (key: string | null) =>
                key
                    ? ctx.storage.signedUrl(
                          "private",
                          key as StorageKey,
                          ART_URL_TTL_SECONDS,
                      )
                    : Promise.resolve(null);
            const pages = await Promise.all(
                rows.map(async (row) => ({
                    ...row,
                    artUrl: await signed(row.artKey),
                })),
            );
            return {
                ...existing,
                coverUrl: await signed(existing.coverKey),
                pages,
            };
        }),

    /** Every Story for this Child, newest first. */
    listForChild: childProcedure.query(async ({ ctx }) => {
        return ctx.db
            .select()
            .from(story)
            .where(eq(story.childId, ctx.child.id))
            .orderBy(desc(story.createdAt));
    }),
});
