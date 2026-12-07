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
