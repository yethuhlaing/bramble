import {
    acceptArc,
    ARC_BEAT_COUNTS,
    fallbackArc,
    fallbackTitle,
    type ArcBeat,
    type ComposedArc,
} from "./arc";
import type { BriefNote, StoryBrief } from "./brief";
import {
    acceptComposed,
    type ComposeRejection,
    type ComposedBeat,
} from "./compose";
import type { EngineProfile } from "./engine";
import { applyLexicon, type LexiconTerm } from "./lexicon";
import type { Sensitivities } from "./safety";
import { resolveStorySettings, type StorySettings } from "./settings";
import type { SkeletonKind } from "./skeleton";
import {
    acceptStoryline,
    type Storyline,
    type StorylineProposal,
} from "./storyline";

/**
 * The Blueprint (E17.5): the plan shown before generation — what the Story
 * is about, who is in it, what happens on each page, and which family words
 * it will use. A Guardian confirms or corrects it; then it is frozen on the
 * Story at `start`.
 *
 * Under ADR 0009 both halves of it are composed. The arc is the one the
 * agent wrote for this Child from the Brief, not a Scenario's pinned
 * Skeleton printed out; a page whose composed line did not survive its
 * checks falls back to the plain arc's line for that position, so the
 * Blueprint is always complete and always readable.
 *
 * Building a Blueprint is still pure and still free: composition happens in
 * the router, once, and its result is passed in here. So correcting the
 * Brief, the cast or the family words re-renders for nothing and spends no
 * Credit (17.6), and what is shown is what the audit log keeps.
 */

export type BlueprintArcStep = {
    beatId: string;
    /** This page's heading, as the agent labelled it. */
    label: string;
    /** What happens on this page: the agent's line, or the plain one. */
    line: string;
    /** Who wrote that line. A Guardian is told which is which. */
    source: "composed" | "authored";
};

/** The Template a Story started from, when it started from one. */
export type BlueprintTemplate = {
    id: string;
    slug: string;
    title: string;
};

export type Blueprint = {
    kind: SkeletonKind;
    /**
     * The Shape, premise and Takeaway (SM3), shown above the Arc and frozen
     * with it. `locked` says the heavy-topic lock holds it to Hard feeling.
     */
    storyline: Storyline;
    /** The working title. A Guardian edits it on the Story, after generation. */
    title: string;
    /** What this Story is about, in the Brief's words. */
    summary: string;
    /**
     * The catalogue Template this began from, or null for a Story that came
     * out of a conversation. It is a provenance record and nothing more: a
     * Template prefills the Brief and then the Story is composed exactly as
     * any other is (ADR 0009).
     */
    template: BlueprintTemplate | null;
    /** Who is in the Story: the Child first, then their people and pets. */
    cast: string[];
    arc: BlueprintArcStep[];
    /** The family words this Story will use verbatim. */
    lexicon: LexiconTerm[];
    /** What the Conversation learned, labelled, so each line is correctable. */
    notes: BriefNote[];
    /** Whether any arc line is the agent's rather than the plain fallback. */
    composed: boolean;
    /**
     * The Story Settings (ADR 0012), resolved to defaults, so what is frozen
     * is complete: a Blueprint never records "whatever the default was".
     */
    settings: StorySettings;
    /**
     * Composed lines that did not survive their checks, with why: Arc lines
     * by Beat id, and the Storyline's as `premise` or `takeaway`. Never
     * shown to a Guardian — the plain line simply stands in its place — but
     * recorded, because a rejected line is the signal that an agent is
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

export type BlueprintInput = {
    kind: SkeletonKind;
    brief: StoryBrief;
    profile: EngineProfile;
    /**
     * The Arc the agent composed. Untrusted by the time it arrives — a
     * Guardian's browser may have held it across a revision — so every line
     * is re-checked here against this Child's Sensitivities, and a line that
     * fails is replaced by the plain arc's line for its position.
     */
    arc: ComposedArc;
    /** This Child's declared Sensitivities. A hard block on a composed line. */
    sensitivities?: Sensitivities;
    /** The catalogue Template this began from, if any. */
    template?: BlueprintTemplate | null;
    /**
     * Whether an agent actually wrote this Arc, or it is the plain one
     * standing in because none could be reached.
     *
     * It cannot be inferred. A plain Arc arrives here looking exactly like a
     * composed one — lines in, lines out — so without being told, a
     * Blueprint built from the fallback would report itself as written for
     * this Child, which is the one thing a Guardian is entitled not to be
     * misled about. Defaults true, because the ordinary caller has an Arc an
     * agent wrote.
     */
    composed?: boolean;
    /**
     * The Storyline proposed for it, by the composer or handed back by a
     * browser. Untrusted, like the Arc: re-checked here.
     */
    storyline?: StorylineProposal;
    /**
     * The heavy-topic lock, as the server decided it. Never read from a
     * browser. Defaults to locked, so a caller that does not know cannot
     * produce a Story told as anything but Hard feeling.
     */
    locked?: boolean;
};

/**
 * Deterministic: the same Arc, Brief and Profile give the same Blueprint,
 * which is what lets `start` freeze a copy that equals what the Guardian
 * confirmed.
 *
 * Note what is *not* deterministic any more, and why that is fine: the Arc
 * itself came from a model call and is therefore an input here rather than
 * something re-derived. That is exactly why the Blueprint is frozen at
 * `start` — re-deriving it later would quietly give the Child a different
 * book from the one that was confirmed.
 */
export function buildBlueprint(input: BlueprintInput): Blueprint {
    const lexicon = input.profile.lexicon ?? [];
    const accepted = acceptStoryline({
        proposed: input.storyline,
        locked: input.locked ?? true,
        sensitivities: input.sensitivities,
        childName: input.profile.name,
    });
    const { shape } = accepted.storyline;
    const plain = fallbackArc(input.kind, shape);

    /**
     * The page count is the kind's, always. The Arc arrives from a browser
     * and could be any length by the time it gets here, so it is re-made
     * rather than trusted: `acceptArc` pads a short one from the plain arc
     * and cuts a long one, which is what keeps "a Short Story is a complete
     * six-page arc" (ADR 0004) true of what is actually generated rather
     * than only of what the agent was asked for.
     */
    const arcInput =
        input.arc.beats.length === ARC_BEAT_COUNTS[input.kind]
            ? input.arc
            : acceptArc({
                  kind: input.kind,
                  proposed: input.arc,
                  childName: input.profile.name,
                  shape,
              }).arc;

    /**
     * The fallback is positional, not keyed: the agent's ids are its own, so
     * there is no plain line that shares an id with a composed one. Pairing
     * them by position is what lets a single refused line degrade to a plain
     * line about the same moment of the arc rather than to nothing.
     */
    const authored = arcInput.beats.map((beat, index) => ({
        beatId: beat.id,
        line: applyLexicon(
            (plain[index] ?? plain[plain.length - 1]!).line,
            lexicon,
        ),
    }));
    /**
     * A plain Arc proposes nothing. Its lines *are* the fallback, so running
     * them through as a proposal would come back marked "composed" — the
     * Blueprint would tell a Guardian a model wrote this for their child
     * when none could be reached.
     *
     * When the caller does not say, it is read off the Arc itself: an Arc
     * whose every line is the plain one for its position is the plain arc.
     * That matters because the Arc comes back through a browser at
     * `blueprint` and `start`, where there is no call to have learned it
     * from — and a flag a client could set is not a thing to let a client
     * set about provenance.
     */
    const looksPlain = arcInput.beats.every(
        (beat, index) =>
            beat.line.trim() ===
            (plain[index] ?? plain[plain.length - 1]!).line,
    );
    const proposed: ComposedBeat[] | undefined =
        (input.composed ?? !looksPlain)
            ? arcInput.beats.map((beat) => ({
                  beatId: beat.id,
                  line: applyLexicon(beat.line, lexicon),
              }))
            : undefined;

    const { arc, rejected, composed } = acceptComposed({
        authored,
        proposed,
        sensitivities: input.sensitivities,
    });

    const labels = new Map(
        arcInput.beats.map((beat, index) => [
            beat.id,
            beat.label || (plain[index] ?? plain[plain.length - 1]!).label,
        ]),
    );

    return {
        kind: input.kind,
        storyline: accepted.storyline,
        title: arcInput.title.trim() || fallbackTitle(input.profile.name),
        summary: input.brief.summary,
        template: input.template ?? null,
        cast: castFromProfile(input.profile),
        arc: arc.map((step) => ({
            beatId: step.beatId,
            label: labels.get(step.beatId) ?? step.beatId,
            line: step.line,
            source: step.source,
        })),
        lexicon: [...lexicon],
        notes: [...input.brief.notes],
        composed,
        rejected: [...accepted.rejected, ...rejected],
        settings: resolveStorySettings(input.brief.settings),
    };
}

/**
 * The plain Blueprint: what a Guardian is shown when composition could not
 * be used at all, because the agent was unreachable.
 *
 * It is a real Blueprint, not an error state. The arc is generic and the
 * Guardian can correct it, which is a worse book than a composed one and a
 * far better outcome than a screen that says the product is broken.
 */
export function plainBlueprint(input: {
    kind: SkeletonKind;
    brief: StoryBrief;
    profile: EngineProfile;
    sensitivities?: Sensitivities;
    template?: BlueprintTemplate | null;
    storyline?: StorylineProposal;
    locked?: boolean;
}): Blueprint {
    const { shape } = acceptStoryline({
        proposed: input.storyline,
        locked: input.locked ?? true,
        childName: input.profile.name,
    }).storyline;
    const { arc } = acceptArc({
        kind: input.kind,
        proposed: undefined,
        childName: input.profile.name,
        shape,
    });
    return buildBlueprint({ ...input, arc, composed: false });
}

/** The Arc a Blueprint carries, for a browser to hand back unchanged. */
export function arcFromBlueprint(blueprint: Blueprint): ComposedArc {
    return {
        title: blueprint.title,
        beats: blueprint.arc.map((step): ArcBeat => ({
            id: step.beatId,
            label: step.label,
            line: step.line,
        })),
    };
}
