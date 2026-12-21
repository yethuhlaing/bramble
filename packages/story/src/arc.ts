import { z } from "zod";

import { HARD_FEELING, SHAPES, type ShapeId } from "./shape";
import {
    AGE_BANDS,
    SHORT_SKELETON_BEAT_COUNT,
    type AgeBand,
    type Skeleton,
    type SkeletonKind,
} from "./skeleton";

/**
 * The Arc (ADR 0009): the shape of one Story, composed for this Child from
 * this conversation rather than looked up from a Scenario.
 *
 * What changed, and why it is worth naming plainly. A Skeleton used to be
 * authored per Scenario, with its Beats' prose written out in full — which
 * is why every Story about a new baby contained the sentence "Then
 * {{babyName}} was really, truly here." That is a fine sentence and a bad
 * product: a family whose week does not match a catalogue entry got the
 * nearest entry anyway, and a family whose week *did* match got the same
 * book as every other family who matched it.
 *
 * An Arc is the alternative. The agent reads the Brief and writes the Beats:
 * how many is fixed by the kind (ADR 0004 — a Short Story is a complete
 * six-Beat arc, never a cut), but what each one *is* comes from the
 * conversation. There is no authored prose left in a page, so a page's whole
 * text is written at generation time, steered by its Beat's line.
 *
 * What still bounds it:
 *
 *   - the Beat count is exact, so a Story cannot run short or long;
 *   - every line is capped to a sentence or two, so an Arc is a plan and
 *     never the prose itself;
 *   - every line is re-checked against the Child's Sensitivities and Crisis
 *     Routing before a Guardian sees it and again on the way into the Story
 *     (`acceptComposed`), because it crosses a browser in between;
 *   - a line that fails any check falls back to its position in
 *     `fallbackArc`, so a bad composition degrades to a plain, serviceable
 *     arc rather than to an error a Guardian has to read.
 *
 * Pure: no IO, no vendor imports.
 */

/** A Full Story's Beat count. Twice the Short arc: the middle earns it. */
export const FULL_ARC_BEAT_COUNT = 12;

/** How many Beats an Arc of each kind has. Exact, never a range. */
export const ARC_BEAT_COUNTS: Record<SkeletonKind, number> = {
    short: SHORT_SKELETON_BEAT_COUNT,
    full: FULL_ARC_BEAT_COUNT,
};

/** A Beat id the agent writes. Slug-shaped, so it is a usable key. */
export const ARC_BEAT_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A plan line is a sentence about a page, never the page. */
export const ARC_LINE_MAX_LENGTH = 200;
/** A Beat's label is a heading: "The wobble", "Someone notices". */
export const ARC_LABEL_MAX_LENGTH = 60;
/** The Story's working title, shown on the Blueprint. */
export const ARC_TITLE_MAX_LENGTH = 120;

/** One Beat, as the agent planned it. */
export const arcBeatSchema = z.object({
    id: z.string().trim().min(1).max(64).regex(ARC_BEAT_ID_PATTERN),
    label: z.string().trim().min(1).max(ARC_LABEL_MAX_LENGTH),
    line: z.string().trim().min(1).max(ARC_LINE_MAX_LENGTH),
});
export type ArcBeat = z.infer<typeof arcBeatSchema>;

/** The whole Arc, as it travels between client, router and Story. */
export const composedArcSchema = z.object({
    title: z.string().trim().min(1).max(ARC_TITLE_MAX_LENGTH),
    beats: z.array(arcBeatSchema).min(1).max(FULL_ARC_BEAT_COUNT),
});
export type ComposedArc = z.infer<typeof composedArcSchema>;

/**
 * The typed output contract for one composition, against one kind.
 *
 * The length is exact, so "write four pages" and "write twenty" are both
 * inexpressible. Ids are slug-shaped and checked unique, because they key
 * the page plan and a duplicate would silently drop a page.
 */
export function composedArcSchemaFor(kind: SkeletonKind) {
    const count = ARC_BEAT_COUNTS[kind];
    return z.object({
        title: z.string().min(1).max(ARC_TITLE_MAX_LENGTH),
        beats: z
            .array(
                z.object({
                    id: z.string().min(1).max(64).regex(ARC_BEAT_ID_PATTERN),
                    label: z.string().min(1).max(ARC_LABEL_MAX_LENGTH),
                    line: z.string().min(1).max(ARC_LINE_MAX_LENGTH),
                }),
            )
            .length(count),
    });
}

/**
 * The plain arc: what a Story is when composition could not be used.
 *
 * It is deliberately generic and deliberately dull. It exists so that a
 * refused line, or an agent that is simply unreachable, still leaves a
 * Guardian with a complete arc they can read, correct and generate from —
 * the same degradation rule the composed Blueprint has always had, now that
 * there is no authored Scenario prose to fall back to.
 *
 * Each Shape authors its own (`shape.ts`). Without a Shape it is Hard
 * feeling's: the movement every Story made before Shapes existed.
 */
export function fallbackArc(
    kind: SkeletonKind,
    shape: ShapeId = HARD_FEELING,
): ArcBeat[] {
    return SHAPES[shape].arcs[kind].map((beat) => ({ ...beat }));
}

/** The working title a Story gets when composition did not supply one. */
export function fallbackTitle(childName: string): string {
    return `A story for ${childName}`;
}

/**
 * The Skeleton an Arc stands in for.
 *
 * This is the whole bridge between composed Stories and the engine. A Beat
 * whose only Variant is a bare slot renders a page that is *entirely* model
 * written — `buildPagePlan` interpolates nothing, `renderPageText` returns
 * the fill, and the Reading Level check measures the whole page rather than
 * a fragment of it. So the existing engine runs a composed Story without
 * knowing one exists, and the plan is still deterministic from pinned
 * inputs: the same Arc always gives the same page plan.
 *
 * The Beat declares no required variables on purpose. A composed Beat has no
 * authored text to guarantee a variable appears in, so declaring one would
 * promise something nothing enforces. What this Child is called reaches the
 * page through the prompt, like everything else the agent is told.
 */
export function skeletonFromArc(
    beats: readonly ArcBeat[],
    kind: SkeletonKind,
): Skeleton {
    return {
        kind,
        beats: beats.map((beat) => ({
            id: beat.id,
            requiredVariables: [],
            variants: Object.fromEntries(
                AGE_BANDS.map((band) => [
                    band,
                    [{ id: "composed", guidance: "{{slot:narration}}" }],
                ]),
            ) as Record<AgeBand, [{ id: string; guidance: string }]>,
        })),
    } as Skeleton;
}

/**
 * Makes an Arc out of what the agent returned, however incomplete.
 *
 * Positional, not keyed: the agent's nth Beat becomes the nth Beat of the
 * arc, and anything missing or malformed at that position is the fallback
 * arc's nth Beat instead. That keeps the count exact by construction — the
 * one property the whole page plan rests on — without ever failing a
 * Guardian's screen over a short list.
 *
 * Ids are made unique here rather than rejected, because a duplicated id
 * would drop a page silently and an id is not a thing a Guardian can see or
 * fix.
 */
export function acceptArc(input: {
    kind: SkeletonKind;
    proposed: { title?: unknown; beats?: readonly unknown[] } | undefined;
    childName: string;
    /** Whose plain arc fills a gap. Hard feeling when not said. */
    shape?: ShapeId;
}): { arc: ComposedArc; composed: boolean } {
    const { kind, proposed, childName } = input;
    const fallback = fallbackArc(kind, input.shape);
    const count = ARC_BEAT_COUNTS[kind];
    const seen = new Set<string>();
    let composed = false;

    const beats: ArcBeat[] = [];
    for (let index = 0; index < count; index += 1) {
        const parsed = arcBeatSchema.safeParse(proposed?.beats?.[index]);
        const spare = fallback[index] ?? fallback[fallback.length - 1]!;
        const beat = parsed.success ? parsed.data : spare;
        if (parsed.success) composed = true;

        let id = beat.id;
        for (let suffix = 2; seen.has(id); suffix += 1) {
            id = `${beat.id}-${suffix}`;
        }
        seen.add(id);
        beats.push({ id, label: beat.label, line: beat.line });
    }

    const title =
        typeof proposed?.title === "string" && proposed.title.trim().length > 0
            ? proposed.title.trim().slice(0, ARC_TITLE_MAX_LENGTH)
            : fallbackTitle(childName);

    return { arc: { title, beats }, composed };
}
