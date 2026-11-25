import { z } from "zod";

/**
 * Mapping (E17.2): resolving a Situation — what a Guardian typed, in their
 * own words — to a Scenario from the catalogue, with a confidence and a
 * record of any Guardian override.
 *
 * ADR 0006: the Composer is a front door, not an author. The model's only
 * job here is to *choose* among authored, clinically signed-off Scenarios;
 * it never invents one and never touches an arc. Everything decidable
 * without a model call is decided here, pure: ranking, the threshold, the
 * nearest alternatives, and what counts as unmapped.
 */

/** What a Guardian may type into the Composer. */
export const SITUATION_MAX_LENGTH = 600;
export const situationSchema = z
    .string()
    .trim()
    .min(3, "Say a little more about what is going on")
    .max(SITUATION_MAX_LENGTH);

/**
 * Below this a Mapping is not acceptable: the Guardian is offered the nearest
 * two Scenarios and a plain "none of these", and the Situation is recorded
 * for content ops (17.8). A product threshold, not a model detail: it sets
 * the "mapped at acceptable confidence" metric and, with it, whether E20 is
 * ever built. A Guardian sees its consequence, never the number.
 */
export const MAPPING_CONFIDENCE_THRESHOLD = 0.6;

/** How many Scenarios an uncertain Mapping offers instead. */
export const MAPPING_ALTERNATIVE_COUNT = 2;

/** One ranked guess from the model. `slug` is validated against the catalogue. */
export const mappingCandidateSchema = z.object({
    slug: z.string().min(1),
    confidence: z.number().min(0).max(1),
});
export type MappingCandidate = z.infer<typeof mappingCandidateSchema>;

/** The model's whole answer: up to three candidates, best first. */
export const mappingVerdictSchema = z.object({
    candidates: z.array(mappingCandidateSchema).min(1).max(3),
});
export type MappingVerdict = z.infer<typeof mappingVerdictSchema>;

/** The slice of a catalogue entry Mapping needs. */
export type MappableScenario = {
    id: string;
    slug: string;
    title: string;
};

export type RankedScenario = MappableScenario & { confidence: number };

export type MappingResolution = {
    /** True when the best candidate clears the threshold. */
    confident: boolean;
    /** The best Scenario, always present: the nearest is offered even when uncertain. */
    best: RankedScenario;
    /** The next-nearest Scenarios, for an uncertain Mapping to offer. */
    alternatives: RankedScenario[];
};

/**
 * Turns the model's ranked guesses into a decision. Candidates naming a slug
 * that is not in the catalogue are dropped — a hallucinated Scenario can
 * never be chosen — and the rest are ranked by confidence. Returns null when
 * nothing usable survives, which the caller treats as unmapped.
 */
export function resolveMapping(
    verdict: MappingVerdict,
    catalogue: readonly MappableScenario[],
    threshold: number = MAPPING_CONFIDENCE_THRESHOLD,
): MappingResolution | null {
    const bySlug = new Map(catalogue.map((entry) => [entry.slug, entry]));
    const seen = new Set<string>();
    const ranked: RankedScenario[] = [];
    for (const candidate of verdict.candidates) {
        const entry = bySlug.get(candidate.slug);
        if (!entry || seen.has(candidate.slug)) continue;
        seen.add(candidate.slug);
        ranked.push({ ...entry, confidence: candidate.confidence });
    }
    ranked.sort((a, b) => b.confidence - a.confidence);
    const [best, ...rest] = ranked;
    if (!best) return null;
    return {
        confident: best.confidence >= threshold,
        best,
        alternatives: rest.slice(0, MAPPING_ALTERNATIVE_COUNT),
    };
}

/** How a Story's Scenario was reached. */
export const MAPPING_SOURCES = ["composer", "catalogue"] as const;
export const mappingSourceSchema = z.enum(MAPPING_SOURCES);
export type MappingSource = z.infer<typeof mappingSourceSchema>;

/**
 * What a Story records about its Mapping: the resolved Scenario, the
 * confidence it was resolved at (null for a catalogue tap, which needs none),
 * and whether a Guardian overrode what the Composer proposed. Frozen on the
 * Story row so the Blueprint-corrected rate (§10) is measurable.
 */
export const storyMappingSchema = z.strictObject({
    source: mappingSourceSchema,
    scenarioId: z.string().min(1),
    slug: z.string().min(1),
    confidence: z.number().min(0).max(1).nullable(),
    overridden: z.boolean(),
    /** What the Composer proposed, when the Guardian chose otherwise. */
    proposedSlug: z.string().min(1).nullable(),
});
export type StoryMapping = z.infer<typeof storyMappingSchema>;
