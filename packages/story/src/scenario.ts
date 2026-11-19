import { z } from "zod";

import { ageBandSchema } from "./skeleton";

/**
 * The Scenario catalogue vocabulary. A Scenario is the real-life situation a
 * Guardian chooses; its catalogue entry states what it is for (blurb) and
 * which Age Bands it suits.
 */

export const SCENARIO_CATEGORIES = [
    "family-changes",
    "fears",
    "body-and-health",
    "behaviour",
    "school-and-social",
    "loss-and-grief",
] as const;
export const scenarioCategorySchema = z.enum(SCENARIO_CATEGORIES);
export type ScenarioCategory = z.infer<typeof scenarioCategorySchema>;

/** What content ops authors for a catalogue entry. */
export const scenarioInputSchema = z.object({
    slug: z
        .string()
        .min(1)
        .max(64)
        .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    category: scenarioCategorySchema,
    title: z.string().min(1).max(120),
    /** What this Scenario is for, shown in the catalogue. */
    blurb: z.string().min(1).max(500),
    /** The Age Bands this Scenario suits. */
    ageBands: z.array(ageBandSchema).min(1),
    /** Sensitive Scenarios (e.g. bereavement) can be gated later (S14). */
    sensitive: z.boolean().default(false),
});
export type ScenarioInput = z.infer<typeof scenarioInputSchema>;
