import { z } from "zod";

import { lineRejection, type LineRejection } from "./compose";
import type { Sensitivities } from "./safety";
import {
    framingGuidance,
    illustratorSystem,
    influenceLines,
    type Framing,
    type StorySettings,
} from "./settings";

/**
 * A Film's Shots (SM17): one Beat of a Film, told as a still that will be
 * moved by a video model. The Arc, Shape and Storyline machinery is the
 * Book's; what differs is written here, in one place:
 *
 * - the words are short, so a Narration runs about eight seconds;
 * - the still is drawn edge to edge, with no Text Well — subtitles are laid
 *   over it later, never painted into it;
 * - a **Motion Note** says what moves in the still: one small action, only
 *   people already there, the camera fixed, nothing entering the frame.
 *
 * Pure: no IO, no vendor imports.
 */

/** About eight seconds of Narration at an unhurried read-aloud pace. */
export const SHOT_WORD_CAP = 20;

/** A Motion Note is one small action, never a scene description. */
export const MOTION_NOTE_MAX_LENGTH = 200;

/** What the writer returns for a Shot's Motion Note. */
export const motionNoteSchema = z
    .string()
    .trim()
    .min(1)
    .max(MOTION_NOTE_MAX_LENGTH);

/** Words as a listener hears them: anything between spaces. */
export function shotWordCount(text: string): number {
    return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Why a Shot's words are too long, in the words the writer is told when it
 * is asked again; null when they fit.
 */
export function shotLengthViolation(text: string): string | null {
    const words = shotWordCount(text);
    return words > SHOT_WORD_CAP
        ? `the Shot runs ${words} words; a Shot has ${SHOT_WORD_CAP} at most`
        : null;
}

/** The rules every Motion Note keeps, as the video model must read them. */
const MOTION_RULES = [
    "One small action, gentle and slow, that a single picture could hold for a few seconds.",
    "Only people and things already in the picture move; nothing and nobody new enters the frame.",
    "The camera stays fixed: no pan, no zoom, no cut.",
    "Describe movement, never words, signs or letters, and nothing frightening.",
];

/**
 * What the writer is told for a Film Shot, appended to the page prompt: the
 * word cap, and the Motion Note it writes alongside the Scene Note.
 */
export function shotGuidance(heroName: string): string {
    return [
        `This page is one Shot of a short animated film about ${heroName}, read aloud over a moving picture.`,
        `Keep its words to ${SHOT_WORD_CAP} words or fewer: one or two short sentences, about eight seconds spoken.`,
        "Also write a motionNote for the animator: one sentence saying what moves in this picture.",
        ...MOTION_RULES.map((rule) => `- ${rule}`),
    ].join("\n");
}

/**
 * The Scene Note guidance for a Film still. The Book's asks for a quiet
 * bottom third to print the words over; a still has no Text Well, so that
 * line is left out and the picture fills the frame.
 */
export function stillSceneNoteGuidance(framing: Framing): string {
    return [
        "Alongside the page text, write a sceneNote for the illustrator: one or two sentences describing this page as a single picture.",
        `Frame it as ${framingGuidance(framing)}.`,
        "Say who is in the picture, what each of them is doing, where they are and what they are looking at. Name the child by name and describe the others by their role (their dad, their little brother, the dog).",
        "Describe things, not words: never mention signs, labels, letters, books with readable text, or anything that would put writing in the picture. Do not quote the page text.",
        "The picture fills the whole frame, edge to edge: it is a film still, with no space kept for words.",
    ].join(" ");
}

/**
 * The prompt for one Film still: the illustrator with no Text Well, the
 * Influences, the framing and the Scene Note. The Shot's words are never an
 * input, as a Page's never are.
 */
export function stillPrompt(input: {
    shotNumber: number;
    shotCount: number;
    sceneNote: string;
    settings: StorySettings;
    framing: Framing;
    /** Redraw ordinal: a redraw asks for a fresh take, not the same draw. */
    attempt?: number;
}): string {
    return [
        illustratorSystem("none"),
        ...influenceLines(input.settings, "illustrator"),
        `This is shot ${input.shotNumber} of ${input.shotCount} of a short film, framed as ${framingGuidance(input.framing)}. It will be animated, so pose people mid-moment with room to move.`,
        ...(input.attempt
            ? [
                  `This is take ${input.attempt + 1} of this shot: compose it freshly, from a different angle, without repeating the previous attempt.`,
              ]
            : []),
        `The scene: ${input.sceneNote}`,
    ].join("\n");
}

/**
 * The prompt that writes a Motion Note for a Shot whose writer left none:
 * read from the Scene Note, never from the words, so the note describes
 * what is in the picture.
 */
export function motionNoteFromScenePrompt(input: {
    childName: string;
    sceneNote: string;
}): string {
    return [
        `A still from a short film about a child called ${input.childName} shows: ${input.sceneNote}`,
        "",
        "Write a motionNote for the animator: one sentence saying what moves in this picture.",
        ...MOTION_RULES.map((rule) => `- ${rule}`),
        "Return only the motionNote.",
    ].join("\n");
}

/**
 * The gate a Guardian's Motion Note passes on the way in (SM18), exactly as
 * an Arc line's: not blank, capped, no template syntax, nothing on the
 * Child's Sensitivities, no Crisis signal.
 */
export function motionNoteRejection(
    note: string,
    sensitivities: Sensitivities,
): LineRejection | null {
    return lineRejection(note, {
        maxLength: MOTION_NOTE_MAX_LENGTH,
        sensitivities,
    });
}
