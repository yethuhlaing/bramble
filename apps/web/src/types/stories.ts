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
type StoryPlanOutput = inferProcedureOutput<AppRouter["story"]["plan"]>;
type StoryStartInput = inferProcedureInput<AppRouter["story"]["start"]>;

/**
 * The agent's plan, line by line (E17.5 revised): what `story.plan` wrote
 * and the browser carries back to `story.blueprint` and `story.start`. Only
 * ever the lines that survived the server's checks, so what is held is
 * always what was shown.
 */
export type ComposedPlan = StoryPlanOutput["composed"];

/** How a Story reached its Scenario, as `story.start` records it. */
export type StoryMappingInput = NonNullable<StoryStartInput["mapping"]>;

/**
 * The Scenario a Conversation settles on (E17.1 revised), as the browser
 * sees it. Written by hand rather than inferred, because the HTTP client
 * serialises the row's dates and the flow never reads them: this is the
 * slice the screens use, and the real answer is assignable to it.
 */
export type ConverseScenario = GalleryScenario & {
    safety: ScenarioDetail["safety"];
    intakeQuestions?: unknown;
};

/**
 * The hand-over to the shelf when a conversation runs its budget of
 * questions without landing on a Scenario (17.8). The fallback, never the
 * front door.
 */
export type ConverseStuck = {
    outcome: "stuck";
    reply: string;
    answers: Record<string, string | boolean>;
    best: ConverseScenario;
    alternatives: Array<GalleryScenario & { confidence: number }>;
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
