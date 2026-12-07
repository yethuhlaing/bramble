import type { StorySettings } from "@bramble/story";

export type FilmFormat = StorySettings["format"];

/**
 * The player's frame, as CSS. A Film is baked at the Format's pixel size
 * (portrait 1080×1920, landscape 1920×1080, square 1080×1080), so the
 * `<video>` is sized to that and never letterboxed inside a Book's 3:4.
 */
const ASPECT: Record<FilmFormat, string> = {
    portrait: "9 / 16",
    landscape: "16 / 9",
    square: "1 / 1",
};

export function filmAspect(format: FilmFormat): string {
    return ASPECT[format];
}

/** How long a Film is, the way a player shows it: m:ss. */
export function durationLabel(seconds: number): string {
    const whole = Math.max(0, Math.round(seconds));
    const minutes = Math.floor(whole / 60);
    const rest = whole % 60;
    return `${minutes}:${rest.toString().padStart(2, "0")}`;
}
