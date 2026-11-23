import type { Database } from "@bramble/db";
import { book, type BookContent } from "@bramble/db/schema/book";
import { characterSheet } from "@bramble/db/schema/character-sheet";
import { profileVersion } from "@bramble/db/schema/child";
import type { StorageKey } from "@bramble/storage";
import {
    page,
    scenario,
    skeletonVersion,
    story,
    type StoryIntakeAnswers,
    type StoryStatus,
} from "@bramble/db/schema/story";
import {
    authoredText,
    buildPagePlan,
    checkReadingLevel,
    EngineError,
    intakeQuestionsSchema,
    parseSkeleton,
    parentLetterSchema,
    renderPageText,
    skeletonKindSchema,
    validateIntakeAnswers,
    type EngineProfile,
    type IntakeAnswers,
} from "@bramble/story";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { recordGenerationEvent } from "../generation-events";
import { illustratePage } from "../jobs/illustrateStory";
import { postGenerationGate } from "../safety";
import { childProcedure } from "../procedures/child";
import { RETRY_BUDGETS, resolveTier } from "../tier";
import { router } from "../index";

/**
 * The Story surface (S4). Access is the Guardianship lookup in
 * `childProcedure` (ADR 0001); every Story read or write is scoped to
 * `ctx.child`. A Story pins `skeleton_version_id` and `profile_version_id`
 * at creation (ADR 0002): a later Profile edit never alters it.
 */

/** How long a Guardian's read of a Page's art or the Cover stays valid. */
const ART_URL_TTL_SECONDS = 3600;

/**
 * Guards every edit or regeneration (S10, ADR 0002): a Story mid-generation
 * would race the job, and a finalised Story is a Book, which never changes.
 */
function assertEditable(status: StoryStatus): void {
    if (status === "generating") {
        throw new TRPCError({
            code: "CONFLICT",
            message: "The Story is still generating",
        });
    }
    if (status === "finalised") {
        throw new TRPCError({
            code: "CONFLICT",
            message: "This Story is finalised: a Book never changes",
        });
    }
}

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

/**
 * The Character Sheet is the Hero's likeness anchor, and every Page's art is
 * drawn from it (F3). It is minted per Profile Version, so a Profile edit
 * leaves the new version without one until it is generated again.
 *
 * Illustration cannot proceed without it, and the job's failure there is
 * non-retriable and arrives only after the whole text pass has been paid
 * for. So the check is made here, at the surface, where it is still a
 * Guardian-fixable precondition rather than a dead Story.
 */
async function assertCharacterSheetExists(
    db: Database,
    profileVersionId: string,
): Promise<void> {
    const [sheet] = await db
        .select({ id: characterSheet.id })
        .from(characterSheet)
        .where(eq(characterSheet.profileVersionId, profileVersionId))
        .limit(1);
    if (!sheet) {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
                "This character has no Character Sheet yet, so their stories cannot be drawn",
        });
    }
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

            // The free tier is the complete Short Skeleton story (ADR 0004):
            // no card, no tier check. A FULL Book is the one-off unlock,
            // answered by Polar — never by a column of ours.
            if (input.kind === "full") {
                const tier = await resolveTier(ctx);
                if (tier !== "paid") {
                    throw new TRPCError({
                        code: "FORBIDDEN",
                        message:
                            "A full Book needs the one-off unlock; the free tier tells the complete short story",
                    });
                }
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

            // Fail before the text pass is paid for, not after it.
            await assertCharacterSheetExists(ctx.db, profileVersionId);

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
            // A failed Story resumes instead of starting over: the job skips
            // every Page already written, so this fills the gaps and cannot
            // overwrite a Page a Guardian has since edited.
            if (existing.status !== "draft" && existing.status !== "failed") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: `A Story in "${existing.status}" cannot start generating`,
                });
            }
            // The one failure that does not resume: a safety gate will give
            // the same answer to the same Story, at the same cost.
            if (existing.failureCode === "refused") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This Story was stopped by a safety check, so it cannot be carried on",
                });
            }

            // Checked against the Story's PINNED version, not the Child's
            // current one: a resume must find the same sheet the Story was
            // started against.
            await assertCharacterSheetExists(ctx.db, existing.profileVersionId);

            const [updated] = await ctx.db
                .update(story)
                .set({
                    status: "generating",
                    failureReason: null,
                    failureCode: null,
                })
                .where(eq(story.id, existing.id))
                .returning();

            const result = await ctx.jobs.publish(
                "story/generate",
                { storyId: existing.id },
                {
                    requestId: ctx.requestId,
                    // Per start, not per Story: a resume is a new submission,
                    // while a double-click inside one is still suppressed.
                    idempotencyKey: `story-generate-${existing.id}-${
                        updated?.updatedAt.getTime() ?? 0
                    }`,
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
            assertEditable(existing.status);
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
            assertEditable(existing.status);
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
            // The S10 retry budget bounds art retries too. The tier is
            // resolved once here; the counter itself lives on the Story.
            if (
                existing.illustrationRetryCount >=
                RETRY_BUDGETS[await resolveTier(ctx)]
            ) {
                throw new TRPCError({
                    code: "TOO_MANY_REQUESTS",
                    message:
                        "This Story has used its illustration retry budget",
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

    /**
     * Inline text edit (S10): the Guardian's own words on one Page. Stored on
     * the Page row, so regenerating a DIFFERENT Page can never undo it. The
     * Guardian is the author here: no model call, no reading-level check.
     */
    updatePageText: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                pageNumber: z.number().int().min(1),
                text: z.string().min(1).max(2000),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertEditable(existing.status);
            const [row] = await ctx.db
                .update(page)
                .set({ text: input.text })
                .where(
                    and(
                        eq(page.storyId, existing.id),
                        eq(page.pageNumber, input.pageNumber),
                    ),
                )
                .returning();
            if (!row) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Page not found",
                });
            }
            return row;
        }),

    /**
     * Regenerates one Page's TEXT (S10): the same single model call the job
     * made for this Page — same plan from the pinned Skeleton and Profile
     * Version, same Reading Level check (S5), same post-generation gate
     * (S14) — bounded by the tier's retry budget. Every attempt counts
     * against `text_retry_count`, so the under-15% regeneration target is
     * measurable. Art regeneration is S9's, with its own counter.
     */
    regeneratePageText: childProcedure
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
            assertEditable(existing.status);
            if (existing.status !== "ready_for_review") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "Only a Story in review can regenerate a Page",
                });
            }

            // Tier resolved once at the mutation; the counter is the Story's.
            if (
                existing.textRetryCount >= RETRY_BUDGETS[await resolveTier(ctx)]
            ) {
                throw new TRPCError({
                    code: "TOO_MANY_REQUESTS",
                    message: "This Story has used its text regeneration budget",
                });
            }

            const [pageRow] = await ctx.db
                .select()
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

            // Counted before the model call: the budget bounds spend, so a
            // rejected or failed attempt consumes a retry too.
            await ctx.db
                .update(story)
                .set({ textRetryCount: existing.textRetryCount + 1 })
                .where(eq(story.id, existing.id));

            const [version] = await ctx.db
                .select()
                .from(skeletonVersion)
                .where(eq(skeletonVersion.id, existing.skeletonVersionId))
                .limit(1);
            const [profile] = await ctx.db
                .select()
                .from(profileVersion)
                .where(eq(profileVersion.id, existing.profileVersionId))
                .limit(1);
            if (!version || !profile) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }

            // The identical deterministic plan the job built (S4): the pinned
            // Skeleton and Profile Version guarantee the same planned Page.
            const engineProfile = {
                name: profile.name,
                pronouns: profile.pronouns,
                ageBand: profile.ageBand,
                readingLevel: profile.readingLevel,
                familyStructure: profile.familyStructure,
                worldDetails: profile.worldDetails,
            } as EngineProfile;
            const plan = buildPagePlan(
                parseSkeleton(version.content),
                engineProfile,
                existing.intakeAnswers as IntakeAnswers,
            );
            const planned = plan.pages.find(
                (p) => p.pageNumber === input.pageNumber,
            );
            if (!planned) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }

            const audit = (
                outcome: "succeeded" | "refused" | "failed",
                outputs?: unknown,
            ) =>
                recordGenerationEvent(ctx.db, {
                    requestId: ctx.requestId,
                    childId: ctx.child.id,
                    kind: "page_text",
                    skeletonVersionId: existing.skeletonVersionId,
                    inputs: {
                        storyId: existing.id,
                        pageNumber: input.pageNumber,
                    },
                    outputs,
                    outcome,
                });

            try {
                const schema = z.object(
                    Object.fromEntries(
                        planned.slots.map((slot) => [
                            slot.name,
                            z.string().min(1),
                        ]),
                    ),
                );
                const { value } = await ctx.ai.text.generate(
                    {
                        role: "text.bulk",
                        schema,
                        prompt: planned.prompt,
                    },
                    { requestId: ctx.requestId },
                );
                const text = renderPageText(planned, value);

                // S5: measured on what the model wrote, exactly as in the
                // job — the fixed template around the slots is the engine's,
                // chosen by Age Band, and no regeneration can shorten it.
                const report = checkReadingLevel(
                    authoredText(planned, value),
                    engineProfile.readingLevel,
                );
                if (!report.ok) {
                    await audit("failed");
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: `Regenerated text violates the ${engineProfile.readingLevel} Reading Level: ${report.violations.join("; ")}`,
                    });
                }
                // S14 gate 2: a not-ok output is discarded, never persisted.
                const verdict = await postGenerationGate(
                    ctx.ai,
                    { text, sensitivities: profile.sensitivities },
                    { requestId: ctx.requestId },
                );
                if (!verdict.ok) {
                    await audit("refused");
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: `Blocked by a safety gate: ${verdict.reason}`,
                    });
                }

                const [row] = await ctx.db
                    .update(page)
                    .set({ text })
                    .where(eq(page.id, pageRow.id))
                    .returning();
                if (!row) {
                    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
                }
                await audit("succeeded", { pageNumber: input.pageNumber });
                return row;
            } catch (error) {
                if (!(error instanceof TRPCError)) {
                    await audit("failed");
                }
                throw error;
            }
        }),

    /**
     * Finalise (S10, ADR 0002): freezes the previewed Story into a `book`
     * row — Page texts, art keys, Cover, title, dedication, Parent Letter and
     * the pinned Skeleton and Profile Versions — and moves the Story to
     * `finalised`. A Book never changes: nothing ever updates a `book` row,
     * and `assertEditable` blocks every later edit or regeneration. Only a
     * Story the Guardian can preview (`ready_for_review`) can be finalised,
     * so nothing reaches a Child unreviewed.
     */
    finalise: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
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
                        existing.status === "finalised"
                            ? "This Story is already a Book"
                            : "Only a previewed Story (ready for review) can be finalised",
                });
            }

            const rows = await ctx.db
                .select()
                .from(page)
                .where(eq(page.storyId, existing.id))
                .orderBy(asc(page.pageNumber));
            const content: BookContent = {
                title: existing.title,
                dedication: existing.dedication,
                parentLetter: existing.parentLetter,
                pages: rows.map((row) => ({
                    pageNumber: row.pageNumber,
                    text: row.text,
                    artKey: row.artKey,
                })),
                coverKey: existing.coverKey,
                skeletonVersionId: existing.skeletonVersionId,
                profileVersionId: existing.profileVersionId,
            };

            const [row] = await ctx.db
                .insert(book)
                .values({
                    childId: ctx.child.id,
                    storyId: existing.id,
                    content,
                })
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            await ctx.db
                .update(story)
                .set({ status: "finalised" })
                .where(eq(story.id, existing.id));
            return row;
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
