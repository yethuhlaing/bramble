import { z } from "zod";

/**
 * The Situation: what a Guardian types, in their own words.
 *
 * This module used to be Mapping (E17.2) — resolving a Situation to a
 * catalogue Scenario at a confidence, with a threshold, the nearest
 * alternatives, and a record of any Guardian override. All of that is gone
 * with the thing it served (ADR 0009): a Story is composed from what the
 * Guardian said rather than assembled from a catalogue entry, so there is
 * nothing left to resolve a Situation *to*.
 *
 * What survives is the Situation itself, which a Story still records
 * verbatim as the account of what was asked for, and the shape of the
 * Mapping that Stories made before ADR 0009 still carry on their row.
 *
 * Pure: no IO, no vendor imports.
 */

/** What a Guardian may type in one turn. */
export const SITUATION_MAX_LENGTH = 600;
export const situationSchema = z
    .string()
    .trim()
    .min(3, "Say a little more about what is going on")
    .max(SITUATION_MAX_LENGTH);

/** How a Story reached its Scenario, before ADR 0009. */
export const MAPPING_SOURCES = ["composer", "catalogue"] as const;
export const mappingSourceSchema = z.enum(MAPPING_SOURCES);
export type MappingSource = z.infer<typeof mappingSourceSchema>;

/**
 * What a Story made before ADR 0009 records about its Mapping: the resolved
 * Scenario, the confidence it was resolved at (null for a catalogue tap,
 * which needed none), and whether a Guardian overrode what the Composer
 * proposed.
 *
 * Nothing writes one any more. It is kept because the column is still there
 * on those rows, and a frozen record is never migrated into a shape nobody
 * saw.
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
