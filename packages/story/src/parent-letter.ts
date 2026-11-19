import { z } from "zod";

/**
 * The Parent Letter (S6): the back Page that tells a Guardian what the Story
 * is doing, how to use it, and what to say after the last page. The PRD pins
 * the conversation prompts at exactly three — enough to start a conversation,
 * few enough to actually be used.
 */
export const PARENT_LETTER_PROMPT_COUNT = 3;

export const parentLetterSchema = z.object({
    /** What this Story is doing for the Child, in plain Guardian language. */
    whatItDoes: z.string().min(1),
    /** How to read and use the Story together. */
    howToUse: z.string().min(1),
    /** Exactly three conversation prompts for after the last page. */
    conversationPrompts: z
        .array(z.string().min(1))
        .length(PARENT_LETTER_PROMPT_COUNT),
});

export type ParentLetter = z.infer<typeof parentLetterSchema>;

/**
 * How generation and the Parent Letter refer to the Child: the name, with the
 * recorded pronunciation beside it where one exists, so the Letter teaches the
 * reader to say it right.
 */
export function childDisplayName(
    name: string,
    namePronunciation: string | null | undefined,
): string {
    return namePronunciation
        ? `${name} (pronounced "${namePronunciation}")`
        : name;
}
