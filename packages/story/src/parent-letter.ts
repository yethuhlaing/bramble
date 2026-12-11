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

/**
 * The prompt that writes the Parent Letter. It is the first thing the adult
 * reads at the back of the PDF, so it is written from the book itself —
 * the plan the Guardian confirmed, page by page — rather than from a title
 * alone, and in the adult's register: second person, plain, no clinic.
 */
export function parentLetterPrompt(input: {
    title: string;
    /** The Child's name with its pronunciation, where one exists. */
    displayName: string;
    /** The bare name, for the body of the letter. */
    childName: string;
    ageBand: string;
    /** What the story is about, from the Brief. */
    summary: string;
    /** Every page's plan, in order. */
    arc: readonly { label: string; line: string }[];
}): string {
    return [
        `Write the Parent Letter for the back of "${input.title}", a picture book for ${input.displayName}, age band ${input.ageBand}.`,
        `What the story is about: ${input.summary}`,
        "",
        "The pages, in order:",
        ...input.arc.map(
            (step, index) => `${index + 1}. ${step.label}: ${step.line}`,
        ),
        "",
        'Write for the parent, not the child: second person, warm, plain. No clinical words, no diagnosis, nothing the parent "should" do. Where the letter names the child, use their name as given above, pronunciation included the first time.',
        `- whatItDoes: two or three sentences on what this story does for ${input.childName}, following its own shape: the feeling is named, someone stays, a small possible thing is tried, the ordinary comes back changed. Point at the story's own moments, not at theory.`,
        `- howToUse: two or three sentences on reading it together: when, how slowly, what to do if ${input.childName} goes quiet or wants to stop, and that reading it many times is the point.`,
        `- promptOne, promptTwo, promptThree: open questions a child of ${input.ageBand} can answer, each about a specific page, none with a right answer. At least one about the feeling and one about the small thing that helped. Under 15 words each.`,
    ].join("\n");
}
