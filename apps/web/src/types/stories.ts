import type { AppRouter } from "@bramble/api/routers/index";
import type { inferProcedureInput, inferProcedureOutput } from "@trpc/server";

/**
 * The shapes the story creation flow renders (W5, E17), alongside the Home's
 * in `./home.ts`.
 *
 * Typed as the routers' own outputs, so a change to `scenario.list`,
 * `story.template`, `story.plan` or `story.blueprint` breaks the screens at
 * compile time.
 */

type ScenarioListOutput = inferProcedureOutput<AppRouter["scenario"]["list"]>;
type StoryBlueprintOutput = inferProcedureOutput<
    AppRouter["story"]["blueprint"]
>;
type StoryPlanOutput = inferProcedureOutput<AppRouter["story"]["plan"]>;
type StoryTemplateOutput = inferProcedureOutput<AppRouter["story"]["template"]>;
type StoryPlanInput = inferProcedureInput<AppRouter["story"]["plan"]>;
type ConversationOutput = inferProcedureOutput<
    AppRouter["story"]["conversation"]
>;
type ConversationsOutput = inferProcedureOutput<
    AppRouter["story"]["conversations"]
>;

/**
 * What the Conversation gathered (E17.1, revised): the only thing a Story is
 * composed from. The agent chooses its own labels, so this is a list of
 * facts rather than a fixed field set — see ADR 0009.
 */
export type StoryBrief = StoryPlanInput["brief"];

/** One thing the Conversation learned, as the Blueprint lists it. */
export type BriefNote = { label: string; value: string };

/**
 * The agent's plan (E17.5, revised): what `story.plan` wrote and the browser
 * carries back to `story.blueprint` and `story.start`. Only ever the lines
 * that survived the server's checks, so what is held is always what was
 * shown.
 */
export type ComposedArc = StoryPlanOutput["arc"];

/**
 * The Storyline (SM3): Shape, premise, Takeaway and the heavy-topic lock,
 * as the server last checked it. The browser carries it back to
 * `story.blueprint` and `story.start` beside the Arc.
 */
export type StorylineView = StoryPlanOutput["storyline"];

/** The Blueprint as the screen renders it (E17.5). */
export type BlueprintView = StoryBlueprintOutput["blueprint"];

/** A Template as `story.template` opens it: a prefilled Brief and prompts. */
export type TemplateOpening = StoryTemplateOutput;

/** One Scenario as the Template gallery needs it (`scenario.list`'s row). */
export type GalleryScenario = ScenarioListOutput[number];

/**
 * A Conversation as its own page rebuilds it: every turn, the Brief the
 * agent is holding, and the plan if one was written. The server's memory of
 * a telling, which is now the only one that counts.
 */
export type LoadedConversation = ConversationOutput;

/** One line of a Guardian's kept conversation. */
export type ChatTurn = ConversationOutput["transcript"][number];

/**
 * One thread in the "pick up where you left off" list, with the Child it
 * belongs to attached — the list crosses Children, the procedure does not.
 */
export type ThreadSummary = ConversationsOutput[number] & {
    childId: string;
    childName: string;
};
