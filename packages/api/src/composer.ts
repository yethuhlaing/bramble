import { AiParseError } from "@bramble/ai";
import type { profileVersion } from "@bramble/db/schema/child";
import {
    acceptArc,
    ARC_BEAT_COUNTS,
    arcFromBlueprint,
    buildBlueprint,
    castFromProfile,
    composePrompt,
    composerOutputSchemaFor,
    composeSystem,
    HARD_FEELING,
    parseShapeId,
    type Blueprint,
    type BlueprintTemplate,
    type ComposedArc,
    type ComposePromptInput,
    type EngineProfile,
    type ShapeId,
    type SkeletonKind,
    type StoryBrief,
} from "@bramble/story";

import type { Context } from "./context";
import { saveThread, type ConversationRow } from "./conversation";
import {
    recordGenerationEvent,
    type GenerationOutcome,
} from "./generation-events";

/**
 * Composing a Blueprint (E17.5, ADR 0009, SM3, SM6): the one model call that
 * writes a Story's plan, shared by everything that asks for one — the first
 * plan, a Guardian's "change this", and a switch of Shape.
 *
 * What bounds the agent is the same for every caller: the output contract
 * fixes the Beat count per kind; a composition the contract rejects, or one
 * naming a Shape the caller did not allow, is not used, and the plain arc
 * of the Shape stands in; `buildBlueprint` re-checks every line against the
 * Child's Sensitivities and Crisis Routing. A failed composition is a plain
 * Blueprint, never an error a Guardian has to read.
 *
 * Text only and free: nothing is created, drawn or charged.
 */

type ComposeContext = Pick<Context, "ai" | "db" | "requestId"> & {
    child: { id: string };
};

export type ComposePlanInput = {
    kind: SkeletonKind;
    brief: StoryBrief;
    /** The Child's current Profile Version, Sensitivities widened. */
    profile: typeof profileVersion.$inferSelect;
    template: BlueprintTemplate | null;
    /** The thread the plan is written back to, when there is one. */
    thread: ConversationRow | null;
    /** The heavy-topic lock as the server decided it. Never a browser's. */
    locked: boolean;
    /**
     * The Shapes the composer may choose from: every Shape for a first
     * plan, Hard feeling alone on a locked Story, the one asked for on a
     * switch. Its first is what a failed composition falls back to when
     * only one was allowed.
     */
    shapes: readonly ShapeId[];
    /** A Guardian's correction of a plan they have already read. */
    revision?: ComposePromptInput["revision"];
    /** What the audit row records the request as. */
    auditInputs: Record<string, unknown>;
    /** The Situation's topic, when it was classified. Audit only. */
    topic?: string | null;
};

export type ComposedPlan = {
    blueprint: Blueprint;
    /**
     * The Arc and the Storyline as they survived their checks. The browser
     * carries these back to `blueprint` and `start`, so what it holds is
     * always what was shown — never a line already refused.
     */
    arc: ComposedArc;
    storyline: Blueprint["storyline"];
};

/** The slice of a Profile Version the engine and the Blueprint read. */
export function engineProfileFrom(
    profile: typeof profileVersion.$inferSelect,
): EngineProfile {
    return {
        name: profile.name,
        pronouns: profile.pronouns,
        ageBand: profile.ageBand,
        readingLevel: profile.readingLevel,
        familyStructure: profile.familyStructure,
        worldDetails: profile.worldDetails,
        lexicon: profile.lexicon,
    } as EngineProfile;
}

/** What the composer handed back, as far as it can be trusted to have shape. */
type ProposedComposition = {
    shape?: unknown;
    premise?: unknown;
    takeaway?: unknown;
    title?: unknown;
    beats?: readonly unknown[];
};

/** One audit row per composing attempt, as every generation leaves (S15). */
export function auditBlueprint(
    ctx: ComposeContext,
    inputs: Record<string, unknown>,
    outcome: GenerationOutcome,
    outputs: unknown,
) {
    return recordGenerationEvent(ctx.db, {
        requestId: ctx.requestId,
        childId: ctx.child.id,
        kind: "blueprint",
        inputs,
        outputs,
        outcome,
    });
}

/**
 * The Shape a refused composition named, if it named one: the contract
 * refused the whole answer, but which kind of story it was is still the
 * best guess at which plain arc to fall back to.
 */
function shapeNamedBy(error: unknown): ShapeId | undefined {
    if (!(error instanceof AiParseError)) return undefined;
    const raw = error.raw as { shape?: unknown } | null | undefined;
    return parseShapeId(raw?.shape) ?? undefined;
}

export async function composePlan(
    ctx: ComposeContext,
    input: ComposePlanInput,
): Promise<ComposedPlan> {
    const { kind, brief, profile, template, thread, locked, shapes } = input;
    const engineProfile = engineProfileFrom(profile);
    const audit = (outcome: GenerationOutcome, outputs: unknown) =>
        auditBlueprint(ctx, input.auditInputs, outcome, outputs);

    let proposed: ProposedComposition | undefined;
    try {
        const { value } = await ctx.ai.text.generate(
            {
                role: "text.bulk",
                schema: composerOutputSchemaFor(kind),
                system: composeSystem(shapes),
                prompt: composePrompt({
                    child: {
                        name: profile.name,
                        ageBand: profile.ageBand,
                        pronouns: profile.pronouns,
                        cast: castFromProfile(engineProfile),
                    },
                    brief,
                    beatCount: ARC_BEAT_COUNTS[kind],
                    avoidTopics: profile.sensitivities.topicsToAvoid,
                    transcript:
                        thread && thread.transcript.length > 0
                            ? thread.transcript
                            : undefined,
                    revision: input.revision,
                }),
            },
            { requestId: ctx.requestId },
        );
        proposed = value;
    } catch (error) {
        await audit("failed", {
            error: error instanceof Error ? error.message : "unknown",
        });
        proposed = { shape: shapeNamedBy(error) };
    }

    /**
     * A composition naming a Shape the caller did not allow is not used at
     * all. On a locked Story its invented events are exactly what the lock
     * exists to keep out; on a switch it is not what the Guardian asked for.
     */
    const named = parseShapeId(proposed?.shape);
    if (!named || !shapes.includes(named)) proposed = undefined;
    const shape =
        named && proposed
            ? named
            : shapes.length === 1
              ? shapes[0]!
              : HARD_FEELING;

    const { arc, composed } = acceptArc({
        kind,
        proposed,
        childName: profile.name,
        shape,
    });
    const blueprint = buildBlueprint({
        kind,
        brief,
        profile: engineProfile,
        arc,
        sensitivities: profile.sensitivities,
        template,
        // Said rather than guessed: this is the one place that knows
        // whether an agent actually wrote anything.
        composed,
        storyline: { ...proposed, shape },
        locked,
    });

    await audit("succeeded", {
        composed: blueprint.composed,
        rejected: blueprint.rejected,
        title: blueprint.title,
        arc: blueprint.arc,
        storyline: blueprint.storyline,
        topic: input.topic ?? null,
    });

    const arcShown = arcFromBlueprint(blueprint);
    if (thread) {
        // What was shown is what the thread remembers, so coming back to
        // this URL shows the same plan rather than writing a second one.
        // The Storyline carries the lock with it.
        await saveThread(ctx.db, thread.id, {
            arc: arcShown,
            brief,
            storyline: blueprint.storyline,
        });
    }

    return { blueprint, arc: arcShown, storyline: blueprint.storyline };
}
