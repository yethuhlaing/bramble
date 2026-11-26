import type { AppRouter } from "@bramble/api/routers/index";
import type { IntakeQuestion } from "@bramble/story";
import type { inferProcedureInput, inferProcedureOutput } from "@trpc/server";

/**
 * The shapes the story creation flow renders (W5, E17), alongside the Home's
 * in `./home.ts`.
 *
 * Typed as the routers' own outputs, so a change to `scenario.list`,
 * `scenario.get`, `story.blueprint` or `story.start` breaks the screens at
 * compile time.
 */

type ScenarioListOutput = inferProcedureOutput<AppRouter["scenario"]["list"]>;
type ScenarioGetOutput = inferProcedureOutput<AppRouter["scenario"]["get"]>;
type StoryBlueprintOutput = inferProcedureOutput<
    AppRouter["story"]["blueprint"]
>;
type StoryStartInput = inferProcedureInput<AppRouter["story"]["start"]>;

/** How a Story reached its Scenario, as `story.start` records it. */
export type StoryMappingInput = NonNullable<StoryStartInput["mapping"]>;

/**
 * What the Composer answers when a Situation maps to a Scenario (E17.2), as
 * the browser sees it. Written by hand rather than inferred, because the
 * HTTP client serialises the row's dates and the flow never reads them: this
 * is the slice the screens use, and the real answer is assignable to it.
 */
export type ComposeMapped = {
    outcome: "mapped";
    confident: boolean;
    confidence: number;
    scenario: GalleryScenario & {
        safety: ScenarioDetail["safety"];
        intakeQuestions?: unknown;
    };
    alternatives: Array<GalleryScenario & { confidence: number }>;
    prefill: Record<string, string | boolean>;
    mapping: StoryMappingInput;
};

/** The Blueprint as the screen renders it (E17.5), with the safety notice. */
export type BlueprintView = StoryBlueprintOutput;

/** One Scenario as the gallery needs it (the full `scenario.list` row). */
export type GalleryScenario = ScenarioListOutput[number];

/** What one Scenario's Intake screen needs, from `scenario.get`. */
export type ScenarioDetail = Pick<
    ScenarioGetOutput,
    "id" | "slug" | "title" | "blurb" | "category" | "sensitive" | "safety"
> & { intakeQuestions: IntakeQuestion[] };
