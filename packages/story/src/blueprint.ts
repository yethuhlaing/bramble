import {
    acceptComposed,
    type ComposeRejection,
    type ComposedBeat,
} from "./compose";
import { buildPagePlan, type EngineProfile } from "./engine";
import type { IntakeAnswers, IntakeQuestion } from "./intake";
import { applyLexicon, type LexiconTerm } from "./lexicon";
import type { StoryMapping } from "./mapping";
import type { Sensitivities } from "./safety";
import type { Skeleton } from "./skeleton";

/**
 * The Blueprint (E17.5): the plan shown before generation — the Scenario and
 * how it was reached, the Cast, the arc in plain language, what the Story is
 * doing, and which family words it will use. A Guardian confirms or corrects
 * it; then it is frozen on the Story at `generate`.
 *
 * The arc is always the pinned Skeleton's Beats, in their order. What each
 * line *says* has two possible authors (E17.5, revised):
 *
 *   - **authored** — the fixed text of the Beat's chosen Variant with the
 *     model's slots left out, which is the part of the page already decided.
 *     This is what a template Blueprint shows, and the fallback everywhere.
 *   - **composed** — the line an agent wrote for this Child from what the
 *     Guardian said, accepted by `acceptComposed` and carried into
 *     generation as that page's steer.
 *
 * Building a Blueprint is still pure and still free: composition happens in
 * the router, once, and its result is passed in here. So correcting answers,
 * cast or family words re-renders for nothing and spends no Credit (17.6),
 * and what is shown is what the audit log keeps.
 */

export type BlueprintArcStep = {
    beatId: string;
    /** The Beat's id, as words: "ordinary-world" → "Ordinary world". */
    label: string;
    /** What happens on this page: the agent's line, or the authored one. */
    line: string;
    /** Who wrote that line. A Guardian is told which is which. */
    source: "composed" | "authored";
};

export type Blueprint = {
    kind: Skeleton["kind"];
    scenario: {
        id: string;
        slug: string;
        title: string;
        /** How it was reached, and at what confidence (null for a catalogue tap). */
        source: StoryMapping["source"];
        confidence: number | null;
        overridden: boolean;
    };
    /** Who is in the Story: the Child first, then their people and pets. */
    cast: string[];
    arc: BlueprintArcStep[];
    /** What the Story is doing, in the Scenario's own authored words. */
    doing: string;
    /** The family words this Story will use verbatim. */
    lexicon: LexiconTerm[];
    /** The Intake as answered, labelled, so each line is correctable. */
    answers: Array<{ key: string; label: string; value: string | boolean }>;
    /** Whether any arc line is the agent's rather than the authored one. */
    composed: boolean;
    /**
     * Composed lines that did not survive `acceptComposed`, with why. Never
     * shown to a Guardian — the authored line simply stands in its place —
     * but recorded, because a rejected line is the signal that an agent is
     * drifting towards something a Child must not read.
     */
    rejected: ComposeRejection[];
};

/** The adults a Family Structure puts in a Story. Never a default of mum and dad. */
const FAMILY_CAST: Record<string, string> = {
    single_parent: "their parent",
    two_mums: "their two mums",
    two_dads: "their two dads",
    grandparent_raised: "their grandparents",
    foster: "their foster carers",
    blended: "their blended family",
};

export function castFromProfile(profile: EngineProfile): string[] {
    const cast = [profile.name];
    cast.push(
        FAMILY_CAST[profile.familyStructure] ??
            profile.familyStructure.replace(/_/g, " "),
    );
    for (const sibling of profile.worldDetails.siblings ?? []) {
        cast.push(sibling.name);
    }
    for (const pet of profile.worldDetails.pets ?? []) {
        cast.push(`${pet.name} (${pet.species})`);
    }
    return cast;
}

function beatLabel(beatId: string): string {
    const words = beatId.replace(/[-_]+/g, " ").trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The fixed text of a page: slots out, whitespace tidied, family words in. */
function fixedLine(template: string, lexicon: readonly LexiconTerm[]): string {
    const stripped = template
        .replace(/\{\{slot:[a-zA-Z][a-zA-Z0-9]*\}\}/g, "")
        .replace(/\s+/g, " ")
        .trim();
    return applyLexicon(stripped, lexicon);
}

export type BlueprintInput = {
    scenario: { id: string; slug: string; title: string; blurb: string };
    skeleton: Skeleton;
    profile: EngineProfile;
    questions: readonly IntakeQuestion[];
    intake: IntakeAnswers;
    mapping: Pick<StoryMapping, "source" | "confidence" | "overridden">;
    /**
     * What the composing agent wrote, if anything. Untrusted by the time it
     * arrives — a Guardian's browser may have held it across a revision —
     * so every line is re-checked here against this Child's Sensitivities,
     * and a line that fails is replaced by its authored one.
     */
    composed?: readonly ComposedBeat[];
    /** This Child's declared Sensitivities. A hard block on a composed line. */
    sensitivities?: Sensitivities;
};

/**
 * Deterministic: the same pinned inputs give the same Blueprint, which is
 * what lets `generate` freeze a copy that equals what the Guardian confirmed.
 * Throws `EngineError` exactly where `buildPagePlan` would, so an
 * unsatisfiable Skeleton is a Blueprint-time failure, not a generation one.
 */
export function buildBlueprint(input: BlueprintInput): Blueprint {
    const lexicon = input.profile.lexicon ?? [];
    const plan = buildPagePlan(input.skeleton, input.profile, input.intake);
    const labels = new Map(input.questions.map((q) => [q.key, q.label]));

    const authored = plan.pages.map((page) => ({
        beatId: page.beatId,
        line: fixedLine(page.template, lexicon),
    }));
    const { arc, rejected, composed } = acceptComposed({
        authored,
        proposed: input.composed,
        sensitivities: input.sensitivities,
    });

    return {
        kind: input.skeleton.kind,
        scenario: {
            id: input.scenario.id,
            slug: input.scenario.slug,
            title: input.scenario.title,
            source: input.mapping.source,
            confidence: input.mapping.confidence,
            overridden: input.mapping.overridden,
        },
        cast: castFromProfile(input.profile),
        arc: arc.map((step) => ({
            beatId: step.beatId,
            label: beatLabel(step.beatId),
            line: step.line,
            source: step.source,
        })),
        doing: input.scenario.blurb,
        lexicon: [...lexicon],
        answers: Object.entries(input.intake).map(([key, value]) => ({
            key,
            label: labels.get(key) ?? key,
            value,
        })),
        composed,
        rejected,
    };
}

/**
 * The arc to hand a composing agent: the authored line for every Beat, in
 * Skeleton order, with its label. Built from the same deterministic plan the
 * Blueprint is, so what the agent rewrites is exactly what a Guardian would
 * otherwise have read.
 */
export function authoredArc(
    input: Pick<BlueprintInput, "skeleton" | "profile" | "intake">,
): Array<{ beatId: string; label: string; authored: string }> {
    const lexicon = input.profile.lexicon ?? [];
    const plan = buildPagePlan(input.skeleton, input.profile, input.intake);
    return plan.pages.map((page) => ({
        beatId: page.beatId,
        label: beatLabel(page.beatId),
        authored: fixedLine(page.template, lexicon),
    }));
}
