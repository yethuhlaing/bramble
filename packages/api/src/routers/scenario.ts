import type { Database } from "@bramble/db";
import { scenario, skeletonVersion } from "@bramble/db/schema/story";
import {
    intakeQuestionsSchema,
    scenarioCategorySchema,
    scenarioInputSchema,
    sensitiveScenarioNotice,
    skeletonSchema,
} from "@bramble/story";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure, publicProcedure, router } from "../index";

/**
 * The Scenario catalogue and the Skeleton authoring surface.
 *
 * These procedures ARE how content ops authors: a new Scenario or Skeleton
 * version is created by calling them — no deploy. The lifecycle of a Skeleton
 * version is draft → clinical sign-off → sample-output review → live, and a
 * live version is immutable: changes create a new version.
 */

async function getVersionOrThrow(db: Database, id: string) {
    const [row] = await db
        .select()
        .from(skeletonVersion)
        .where(eq(skeletonVersion.id, id));
    if (!row) {
        throw new TRPCError({ code: "NOT_FOUND" });
    }
    return row;
}

export const scenarioRouter = router({
    /** The catalogue: live Scenarios, optionally one category. */
    list: publicProcedure
        .input(
            z
                .object({ category: scenarioCategorySchema.optional() })
                .default({}),
        )
        .query(async ({ ctx, input }) => {
            const rows = await ctx.db
                .select({
                    id: scenario.id,
                    slug: scenario.slug,
                    category: scenario.category,
                    title: scenario.title,
                    blurb: scenario.blurb,
                    ageBands: scenario.ageBands,
                    sensitive: scenario.sensitive,
                })
                .from(scenario)
                .where(
                    input.category
                        ? and(
                              isNotNull(scenario.liveAt),
                              eq(scenario.category, input.category),
                          )
                        : isNotNull(scenario.liveAt),
                );
            return rows;
        }),

    /** One Scenario with its Skeleton version history (content included). */
    get: publicProcedure
        .input(z.object({ slug: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const [row] = await ctx.db
                .select()
                .from(scenario)
                .where(eq(scenario.slug, input.slug));
            if (!row) {
                throw new TRPCError({ code: "NOT_FOUND" });
            }
            const versions = await ctx.db
                .select()
                .from(skeletonVersion)
                .where(eq(skeletonVersion.scenarioId, row.id))
                .orderBy(skeletonVersion.kind, desc(skeletonVersion.version));
            return {
                ...row,
                skeletonVersions: versions,
                /**
                 * Sensitive Scenarios display the Medical Disclaimer and
                 * resource links (S14); null for the rest.
                 */
                safety: sensitiveScenarioNotice(row),
            };
        }),

    /** Adds a catalogue entry. Authoring needs no deploy. */
    create: protectedProcedure
        .input(scenarioInputSchema)
        .mutation(async ({ ctx, input }) => {
            const [row] = await ctx.db
                .insert(scenario)
                .values(input)
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /**
     * Authors the Scenario's Intake questions: 3–6 targeted, typed questions
     * a Guardian answers per Story in under 90 seconds. Validated here, at
     * authoring time; S4 validates each Story's answers against them with
     * `validateIntakeAnswers` before a Story may start.
     */
    setIntakeQuestions: protectedProcedure
        .input(
            z.object({
                scenarioId: z.string().min(1),
                questions: z.unknown(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const parsed = intakeQuestionsSchema.safeParse(input.questions);
            if (!parsed.success) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: `Invalid Intake questions: ${parsed.error.message}`,
                });
            }
            const [row] = await ctx.db
                .update(scenario)
                .set({ intakeQuestions: parsed.data })
                .where(eq(scenario.id, input.scenarioId))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "NOT_FOUND" });
            }
            return row;
        }),

    /**
     * Authors the next Skeleton version of its kind, as a draft. The Skeleton
     * is validated here, at authoring time — never at generation time.
     */
    authorSkeleton: protectedProcedure
        .input(
            z.object({
                scenarioId: z.string().min(1),
                skeleton: z.unknown(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const parsed = skeletonSchema.safeParse(input.skeleton);
            if (!parsed.success) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: `Invalid Skeleton: ${parsed.error.message}`,
                });
            }
            const [owner] = await ctx.db
                .select({ id: scenario.id })
                .from(scenario)
                .where(eq(scenario.id, input.scenarioId));
            if (!owner) {
                throw new TRPCError({ code: "NOT_FOUND" });
            }
            const [latest] = await ctx.db
                .select({ version: skeletonVersion.version })
                .from(skeletonVersion)
                .where(
                    and(
                        eq(skeletonVersion.scenarioId, input.scenarioId),
                        eq(skeletonVersion.kind, parsed.data.kind),
                    ),
                )
                .orderBy(desc(skeletonVersion.version))
                .limit(1);
            const [row] = await ctx.db
                .insert(skeletonVersion)
                .values({
                    scenarioId: input.scenarioId,
                    kind: parsed.data.kind,
                    version: (latest?.version ?? 0) + 1,
                    content: parsed.data,
                })
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /** Edits a draft in place. A live version is immutable. */
    updateSkeleton: protectedProcedure
        .input(
            z.object({
                skeletonVersionId: z.string().min(1),
                skeleton: z.unknown(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getVersionOrThrow(
                ctx.db,
                input.skeletonVersionId,
            );
            if (existing.status === "live") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "A live Skeleton version is immutable; author a new version instead",
                });
            }
            const parsed = skeletonSchema.safeParse(input.skeleton);
            if (!parsed.success) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: `Invalid Skeleton: ${parsed.error.message}`,
                });
            }
            if (parsed.data.kind !== existing.kind) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "A version cannot change kind",
                });
            }
            const [row] = await ctx.db
                .update(skeletonVersion)
                .set({
                    content: parsed.data,
                    // Edits invalidate prior reviews.
                    reviewedBy: null,
                    reviewedAt: null,
                    sampleApprovedAt: null,
                    sampleNotes: null,
                })
                .where(eq(skeletonVersion.id, input.skeletonVersionId))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /** Records the clinical sign-off: which clinician reviewed it and when. */
    signOffSkeleton: protectedProcedure
        .input(
            z.object({
                skeletonVersionId: z.string().min(1),
                reviewedBy: z.string().min(1),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getVersionOrThrow(
                ctx.db,
                input.skeletonVersionId,
            );
            if (existing.status === "live") {
                throw new TRPCError({ code: "CONFLICT" });
            }
            const [row] = await ctx.db
                .update(skeletonVersion)
                .set({ reviewedBy: input.reviewedBy, reviewedAt: new Date() })
                .where(eq(skeletonVersion.id, input.skeletonVersionId))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /** Records the sample-output review, required before going live. */
    approveSample: protectedProcedure
        .input(
            z.object({
                skeletonVersionId: z.string().min(1),
                sampleNotes: z.string().min(1),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getVersionOrThrow(
                ctx.db,
                input.skeletonVersionId,
            );
            if (existing.status === "live") {
                throw new TRPCError({ code: "CONFLICT" });
            }
            const [row] = await ctx.db
                .update(skeletonVersion)
                .set({
                    sampleApprovedAt: new Date(),
                    sampleNotes: input.sampleNotes,
                })
                .where(eq(skeletonVersion.id, input.skeletonVersionId))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /**
     * Takes one Skeleton version live. Requires the clinical sign-off and the
     * sample-output review; from here the version is immutable.
     */
    setSkeletonLive: protectedProcedure
        .input(z.object({ skeletonVersionId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const existing = await getVersionOrThrow(
                ctx.db,
                input.skeletonVersionId,
            );
            if (!existing.reviewedBy || !existing.reviewedAt) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "A Skeleton version cannot go live without clinical sign-off",
                });
            }
            if (!existing.sampleApprovedAt) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "A Skeleton version cannot go live before its sample output is reviewed",
                });
            }
            const [row] = await ctx.db
                .update(skeletonVersion)
                .set({ status: "live" })
                .where(eq(skeletonVersion.id, input.skeletonVersionId))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /**
     * Puts the Scenario in the catalogue. Both a full and a Short Skeleton
     * must be live (each live version carries its sign-off) — ADR 0004.
     */
    /**
     * Puts a Template in the catalogue.
     *
     * This used to require both Skeleton kinds authored, signed off and
     * live, because a Scenario *was* the Story: a Guardian who tapped one
     * with no live Skeleton had nothing to generate from. Under ADR 0009 a
     * catalogue entry is a Template — a prefilled Brief and a few prompts —
     * and the Story is composed from that, so there is nothing left to wait
     * for. What it needs is the thing it actually contributes: prompts.
     */
    goLive: protectedProcedure
        .input(z.object({ scenarioId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const [existing] = await ctx.db
                .select({ intakeQuestions: scenario.intakeQuestions })
                .from(scenario)
                .where(eq(scenario.id, input.scenarioId))
                .limit(1);
            if (!existing) {
                throw new TRPCError({ code: "NOT_FOUND" });
            }
            const prompts = Array.isArray(existing.intakeQuestions)
                ? existing.intakeQuestions
                : [];
            if (prompts.length === 0) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "A Template cannot go live with no prompts: there would be nothing to fill in",
                });
            }
            const [row] = await ctx.db
                .update(scenario)
                .set({ liveAt: new Date() })
                .where(eq(scenario.id, input.scenarioId))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "NOT_FOUND" });
            }
            return row;
        }),
});
