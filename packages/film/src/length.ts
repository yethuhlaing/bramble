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
