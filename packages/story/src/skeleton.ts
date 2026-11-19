import { z } from "zod";

/**
 * The Skeleton format: the contract between content ops and the engine.
 *
 * A Skeleton is ordered Beats; each Beat declares the variables it requires
 * and carries Variants per Age Band. The model fills a Skeleton — it never
 * invents the arc — so an invalid Skeleton must be rejected here, at
 * authoring time, not at generation time.
 *
 * Per ADR 0003, Reading Level is a generation parameter and is NOT a Skeleton
 * Variant axis: one Skeleton per Scenario per Age Band per kind.
 *
 * This package is pure: no IO, no vendor imports. S4 (engine), S5 (reading
 * level) and S14 (safety gates) build on these types.
 */

/** The developmental ranges Skeletons are authored for (ADR 0003). */
export const AGE_BANDS = ["2-4", "5-7", "8-10"] as const;
export const ageBandSchema = z.enum(AGE_BANDS);
export type AgeBand = z.infer<typeof ageBandSchema>;

/** Per ADR 0004 the free tier is a complete six-beat story, never a cut. */
export const SHORT_SKELETON_BEAT_COUNT = 6;

export const SKELETON_KINDS = ["full", "short"] as const;
export const skeletonKindSchema = z.enum(SKELETON_KINDS);
export type SkeletonKind = z.infer<typeof skeletonKindSchema>;

/** An alternative treatment of a Beat for one Age Band. */
export const variantSchema = z.object({
    id: z.string().min(1),
    /** What this Beat must convey, in the clinician-approved treatment. */
    guidance: z.string().min(1),
});
export type Variant = z.infer<typeof variantSchema>;

const variantsByAgeBandSchema = z.object(
    Object.fromEntries(
        AGE_BANDS.map((band) => [band, z.array(variantSchema).min(1)]),
    ) as Record<AgeBand, z.ZodArray<typeof variantSchema>>,
);

/** One ordered narrative moment. The unit a Skeleton is authored in. */
export const beatSchema = z.object({
    id: z.string().min(1),
    /** Variable names generation must supply (from Profile and Intake). */
    requiredVariables: z.array(z.string().min(1)),
    /** At least one Variant for every Age Band. */
    variants: variantsByAgeBandSchema,
});
export type Beat = z.infer<typeof beatSchema>;

export const skeletonSchema = z
    .object({
        kind: skeletonKindSchema,
        /** Ordered: beats[0] opens the story, the last beat ends it. */
        beats: z.array(beatSchema).min(1),
    })
    .check((ctx) => {
        const { kind, beats } = ctx.value;
        if (kind === "short" && beats.length !== SHORT_SKELETON_BEAT_COUNT) {
            ctx.issues.push({
                code: "custom",
                message: `A Short Skeleton has exactly ${SHORT_SKELETON_BEAT_COUNT} Beats with a complete arc (ADR 0004); got ${beats.length}`,
                input: beats,
                path: ["beats"],
            });
        }
        const ids = new Set(beats.map((b) => b.id));
        if (ids.size !== beats.length) {
            ctx.issues.push({
                code: "custom",
                message: "Beat ids must be unique within a Skeleton",
                input: beats,
                path: ["beats"],
            });
        }
    });
export type Skeleton = z.infer<typeof skeletonSchema>;

/** Parses and validates an authored Skeleton; throws ZodError if invalid. */
export function parseSkeleton(input: unknown): Skeleton {
    return skeletonSchema.parse(input);
}
