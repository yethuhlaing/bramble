import { z } from "zod";

import {
    ARC_BEAT_COUNTS,
    ARC_BEAT_ID_PATTERN,
    ARC_LABEL_MAX_LENGTH,
    ARC_LINE_MAX_LENGTH,
    ARC_TITLE_MAX_LENGTH,
} from "./arc";
import { lineRejection, type ComposeRejection } from "./compose";
import type { Sensitivities } from "./safety";
import {
    fallbackPremise,
    HARD_FEELING,
    INVENTIVE_SHAPE_IDS,
    parseShapeId,
    SHAPES,
    shapeIdSchema,
    type ShapeId,
} from "./shape";
import type { SkeletonKind } from "./skeleton";

/**
 * The Storyline (SM3): the Shape, a one-sentence premise and the Takeaway,
 * shown at the top of the Blueprint and frozen with it.
 *
 * The composer proposes all three; this module decides what survives. The
 * premise and the Takeaway are Guardian-visible lines that steer the book,
 * so they meet the same gate an Arc line does (`lineRejection`). The Shape
 * is bounded by the heavy-topic lock, which is decided on the server and
 * never by the composer or the browser.
 *
 * Pure: no IO, no vendor imports.
 */

/** A premise is one sentence about the Story, never its prose. */
export const PREMISE_MAX_LENGTH = 200;
/** A Takeaway is a line a Child can say to themself. */
export const TAKEAWAY_MAX_LENGTH = 120;

export type Storyline = {
    shape: ShapeId;
    premise: string;
    /** The thought the Hero ends on. Null on a Shape that carries none. */
    takeaway: string | null;
    /** Held to Hard feeling by the heavy-topic lock. */
    locked: boolean;
};

/** A Storyline as the browser hands it back. Untrusted; capped at the door. */
export const storylineInputSchema = z.object({
    shape: shapeIdSchema,
    premise: z.string().trim().min(1).max(PREMISE_MAX_LENGTH),
    takeaway: z.string().trim().max(TAKEAWAY_MAX_LENGTH).nullable(),
});
export type StorylineInput = z.infer<typeof storylineInputSchema>;

/** A Guardian's edit of the Storyline: either field, capped. */
export const storylineEditSchema = z
    .object({
        premise: z.string().trim().min(1).max(PREMISE_MAX_LENGTH).optional(),
        takeaway: z.string().trim().min(1).max(TAKEAWAY_MAX_LENGTH).optional(),
    })
    .refine(
        (edit) => edit.premise !== undefined || edit.takeaway !== undefined,
        {
            message: "Change the premise or the Takeaway",
        },
    );
export type StorylineEdit = z.infer<typeof storylineEditSchema>;

/* ------------------------------------------------- the composer's contract */

/**
 * The typed output contract for one composition, against one kind: the
 * Storyline plus the Arc.
 *
 * Discriminated on the Shape, because Hard feeling carries no Takeaway:
 * a Takeaway on it is not expressible rather than merely refused later.
 * The Beat count is exact per kind, as `composedArcSchemaFor`'s is.
 */
export function composerOutputSchemaFor(kind: SkeletonKind) {
    const common = {
        title: z.string().min(1).max(ARC_TITLE_MAX_LENGTH),
        premise: z.string().min(1).max(PREMISE_MAX_LENGTH),
        beats: z
            .array(
                z.object({
                    id: z.string().min(1).max(64).regex(ARC_BEAT_ID_PATTERN),
                    label: z.string().min(1).max(ARC_LABEL_MAX_LENGTH),
                    line: z.string().min(1).max(ARC_LINE_MAX_LENGTH),
                }),
            )
            .length(ARC_BEAT_COUNTS[kind]),
    };
    return z.discriminatedUnion("shape", [
        z.object({
            ...common,
            shape: z.literal(HARD_FEELING),
            takeaway: z.literal(""),
        }),
        z.object({
            ...common,
            shape: z.enum(INVENTIVE_SHAPE_IDS),
            takeaway: z.string().min(1).max(TAKEAWAY_MAX_LENGTH),
        }),
    ]);
}
export type ComposerOutput = z.infer<
    ReturnType<typeof composerOutputSchemaFor>
>;

/* ------------------------------------------------------------- acceptance */

/** What was proposed, from the composer or a browser. Any field may be junk. */
export type StorylineProposal = {
    shape?: unknown;
    premise?: unknown;
    takeaway?: unknown;
};

export type AcceptStorylineInput = {
    proposed: StorylineProposal | undefined;
    /** The heavy-topic lock, as the server decided it. */
    locked: boolean;
    sensitivities?: Sensitivities;
    childName: string;
};

/**
 * The Storyline fit to show and to freeze, however bad the proposal.
 *
 * Never fails: a locked Story is Hard feeling whatever was proposed; an
 * unknown Shape is Hard feeling; a premise that fails its gate is the
 * Shape's plain premise; a Takeaway that fails is the Shape's plain one;
 * and a Shape that carries none has none. Every replacement is recorded,
 * keyed `premise` or `takeaway`, beside the Arc's own refusals.
 *
 * Strictness belongs to the callers that need it: a confirm that breaks
 * the lock is refused (`storylineLockViolation`), and a Guardian's premise
 * edit that fails is refused rather than replaced.
 */
export function acceptStoryline(input: AcceptStorylineInput): {
    storyline: Storyline;
    rejected: ComposeRejection[];
} {
    const { proposed, locked, sensitivities, childName } = input;
    const shape = locked
        ? HARD_FEELING
        : (parseShapeId(proposed?.shape) ?? HARD_FEELING);
    const rejected: ComposeRejection[] = [];

    const gate = (
        field: "premise" | "takeaway",
        value: unknown,
        maxLength: number,
    ): string | null => {
        if (typeof value !== "string") return null;
        const failed = lineRejection(value, { maxLength, sensitivities });
        if (!failed) return value.trim();
        rejected.push({ beatId: field, ...failed });
        return null;
    };

    const premise =
        gate("premise", proposed?.premise, PREMISE_MAX_LENGTH) ??
        fallbackPremise(shape, childName);

    const takeaway = SHAPES[shape].carriesTakeaway
        ? (gate("takeaway", proposed?.takeaway, TAKEAWAY_MAX_LENGTH) ??
          SHAPES[shape].fallbackTakeaway)
        : null;

    return { storyline: { shape, premise, takeaway, locked }, rejected };
}

/** The plain Storyline: what a Story is told as when nothing was composed. */
export function plainStoryline(
    childName: string,
    locked = true,
    shape: ShapeId = HARD_FEELING,
): Storyline {
    return acceptStoryline({
        proposed: { shape },
        locked,
        childName,
    }).storyline;
}

/**
 * What a proposal asks for that the heavy-topic lock forbids: another Shape,
 * or a Takeaway. Null when it asks for nothing forbidden.
 *
 * Checked when a Blueprint is confirmed, because the Blueprint crosses a
 * browser between being composed and being confirmed: a request carrying
 * either on a locked Story is refused, never quietly corrected.
 */
export function storylineLockViolation(
    proposed: { shape?: unknown; takeaway?: unknown } | undefined,
    locked: boolean,
): "shape" | "takeaway" | null {
    if (!locked || !proposed) return null;
    if (proposed.shape !== undefined && proposed.shape !== HARD_FEELING) {
        return "shape";
    }
    if (typeof proposed.takeaway === "string" && proposed.takeaway.trim()) {
        return "takeaway";
    }
    return null;
}

/** A Storyline read back from a stored row, or null when it is not one. */
export function storedStoryline(value: unknown): Storyline | null {
    const parsed = z
        .object({
            shape: shapeIdSchema,
            premise: z.string(),
            takeaway: z.string().nullable(),
            locked: z.boolean(),
        })
        .safeParse(value);
    return parsed.success ? parsed.data : null;
}

/**
 * The Takeaway a frozen Blueprint hands the last Page's writer (SM4), or
 * null: none on a Story frozen before Storylines, none on Hard feeling, and
 * none on a locked Story whatever a stored row claims.
 */
export function takeawayOf(storyline: unknown): string | null {
    const stored = storedStoryline(storyline);
    if (!stored || stored.locked || !SHAPES[stored.shape].carriesTakeaway) {
        return null;
    }
    return stored.takeaway?.trim() || null;
}
