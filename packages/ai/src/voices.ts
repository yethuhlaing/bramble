/**
 * The stock Voices a Film may be narrated in (glossary: Voice).
 *
 * This file is data with no provider import, so the Film Blueprint (FM4) can
 * list the choices — `import { NARRATION_VOICES } from "@bramble/ai/voices"`
 * — without pulling in the ElevenLabs client. The id is what `ai.speak`
 * sends; the name and description are what a Guardian reads.
 *
 * Every entry is an ElevenLabs premade voice, available to every account
 * without cloning. Check ids against `GET /v1/voices` (category "premade"):
 * ElevenLabs retires old defaults (e.g. Rachel) into the Voice Library, and
 * free-tier keys get 402 on library voices. Four, not forty: a Guardian is choosing a reader for a
 * bedtime story, not browsing a catalogue. A Guardian's own voice is E8.2.
 */
export type NarrationVoice = {
    /** ElevenLabs voice id. */
    id: string;
    /** Guardian-facing name. */
    name: string;
    /** One line a Guardian can choose by. */
    description: string;
};

export const NARRATION_VOICES: readonly NarrationVoice[] = [
    {
        id: "EXAVITQu4vr4xnSDxMaL",
        name: "Sarah",
        description: "Calm and reassuring, an even bedtime pace.",
    },
    {
        id: "JBFqnCBsd6RMkjVDRZzb",
        name: "George",
        description: "Deep and unhurried, a storyteller by the fire.",
    },
    {
        id: "pFZP5JQG7iQjIQuC4Bku",
        name: "Lily",
        description: "Bright and gentle, the voice of a favourite teacher.",
    },
    {
        id: "onwK4e9ZLuTAKqWW03F9",
        name: "Daniel",
        description: "Steady and clear, a reassuring reader.",
    },
];

/** The voice for an id, or null for one not offered here. */
export function narrationVoice(id: string): NarrationVoice | null {
    return NARRATION_VOICES.find((entry) => entry.id === id) ?? null;
}
