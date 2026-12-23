/**
 * The Page length rule (FM2). Narration sets how long a Page stays on
 * screen: its spoken seconds plus a breath, never under a floor, so a
 * one-line Page is still a Page and not a flash. The Cover has no
 * Narration and is a fixed title card. Pure, no model.
 */

/** Added after the Narration ends, so the words are read before they go. */
export const NARRATION_TAIL_SECONDS = 1.5;
/** The shortest a Page is ever on screen. */
export const MIN_PAGE_SECONDS = 4;
/** The Cover's length; it carries no Narration. */
export const COVER_SECONDS = 3;
/** The crossfade between consecutive Pages. */
export const CROSSFADE_SECONDS = 0.6;

export function pageSeconds(input: { narrationSeconds?: number }): number {
    const spoken = input.narrationSeconds ?? 0;
    return Math.max(MIN_PAGE_SECONDS, spoken + NARRATION_TAIL_SECONDS);
}

/**
 * How long a Film of these clips runs once assembled: every clip end to
 * end, less one crossfade per join, since consecutive clips overlap while
 * one fades into the next. What the render's QA expects the mp4 to be.
 */
export function filmSeconds(clipSeconds: readonly number[]): number {
    const total = clipSeconds.reduce((sum, seconds) => sum + seconds, 0);
    return total - CROSSFADE_SECONDS * Math.max(clipSeconds.length - 1, 0);
}

/**
 * The clip-length rule (SM19). A generated clip is paid for by the second,
 * so a Shot is animated for no longer than it is heard: its measured
 * Narration plus a short tail, rounded up to a length the bound video model
 * supports, never past a ceiling. Pure, no model.
 */

/** Added after a Shot's Narration, so the motion settles before the cut. */
export const SHOT_TAIL_SECONDS = 1;
/** The longest a Shot is ever animated for. */
export const MAX_CLIP_SECONDS = 10;

export type ClipLength = {
    /** What the video model is asked for: one of its supported lengths. */
    seconds: number;
    /**
     * The Narration does not fit under the ceiling: its line is to be
     * rewritten shorter and spoken again.
     */
    rewrite: boolean;
};

export function clipLength(input: {
    narrationSeconds: number;
    /** The bound model's supported lengths, in seconds. */
    lengths: readonly number[];
}): ClipLength {
    const allowed = [...input.lengths]
        .filter((length) => length <= MAX_CLIP_SECONDS)
        .sort((a, b) => a - b);
    const longest = allowed.at(-1);
    if (longest === undefined) {
        throw new Error(
            `no supported clip length is ${MAX_CLIP_SECONDS} s or under: ${input.lengths.join(", ")}`,
        );
    }
    const needed = input.narrationSeconds + SHOT_TAIL_SECONDS;
    const fits = allowed.find((length) => length >= needed);
    return fits === undefined
        ? { seconds: longest, rewrite: true }
        : { seconds: fits, rewrite: false };
}
