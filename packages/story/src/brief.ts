import { z } from "zod";

import { storySettingsSchema, type StorySettings } from "./settings";

/**
 * The Brief (E17.1, revised again): what the Conversation actually gathered.
 *
 * Until now the Conversation's job was to *recognise* a Situation — to rank
 * it against the Scenario catalogue and then ask that Scenario's authored
 * Intake questions. Every Story was therefore one of the catalogue's
 * stories with a name substituted in, and the questions a Guardian answered
 * were the ones some other family's Scenario happened to declare.
 *
 * The Brief replaces both halves of that. The agent listens, asks whatever
 * it most needs to know about *this* child and *this* week, and keeps a
 * running note of what it has learned. There is no fixed question set and no
 * catalogue to land on: the Brief is whatever the conversation turned out to
 * be about.
 *
 * It is still *typed*, and that is not a contradiction. The shape is
 * free-form — the agent chooses every label — but it is a bounded list of
 * short label/value pairs rather than prose, for three reasons:
 *
 *   - a Guardian corrects the Brief on the Blueprint, line by line, and
 *     prose has no lines to correct;
 *   - a Template prefills it, which needs somewhere to put the values;
 *   - what is stored on the Story is the record of what was asked for, and
 *     a paragraph is a worse record than the facts it was built from.
 *
 * Pure: no IO, no vendor imports.
 */

/** A label is a few words: "What happened", "How she reacts". */
export const BRIEF_LABEL_MAX_LENGTH = 60;
/** A value is a fact, not a paragraph. Long enough to hold a sentence. */
export const BRIEF_VALUE_MAX_LENGTH = 300;
/** The one-line answer to "what is this story about". */
export const BRIEF_SUMMARY_MAX_LENGTH = 300;

/**
 * How many notes a Brief may hold. Six is the ceiling a Guardian can still
 * read and correct in one screen, and more than a five-turn conversation can
 * honestly have learned.
 */
export const BRIEF_MAX_NOTES = 8;

/** One thing the agent learned, as it chose to label it. */
export const briefNoteSchema = z.object({
    label: z.string().trim().min(1).max(BRIEF_LABEL_MAX_LENGTH),
    value: z.string().trim().min(1).max(BRIEF_VALUE_MAX_LENGTH),
});
export type BriefNote = z.infer<typeof briefNoteSchema>;

/**
 * Everything the Conversation knows, and the only input composition reads
 * besides the Profile. A Brief with a summary and no notes is a valid Brief:
 * a Guardian who said one clear thing and tapped "make it" gets a Story.
 */
export const storyBriefSchema = z.object({
    /** What this Story is about, in one line, in the agent's words. */
    summary: z.string().trim().min(1).max(BRIEF_SUMMARY_MAX_LENGTH),
    notes: z.array(briefNoteSchema).max(BRIEF_MAX_NOTES).default([]),
    /**
     * The Story Settings (ADR 0012): how this Story is told and drawn.
     * Optional on the way in — a Brief written before Settings existed, or
     * by a Guardian who never touched them, is a complete Brief — and
     * resolved to the defaults wherever they are read.
     */
    settings: storySettingsSchema.optional(),
});
export type StoryBrief = z.infer<typeof storyBriefSchema>;

/** Carries the Settings through a Brief rewrite; a turn that said nothing keeps them. */
export function withSettings(
    brief: StoryBrief,
    settings: StorySettings | undefined,
): StoryBrief {
    return settings ? { ...brief, settings } : brief;
}

/** The typed output contract for the notes the agent reports each turn. */
export function briefNotesSchema() {
    return z
        .array(
            z.object({
                label: z.string().min(1).max(BRIEF_LABEL_MAX_LENGTH),
                value: z.string().min(1).max(BRIEF_VALUE_MAX_LENGTH),
            }),
        )
        .max(BRIEF_MAX_NOTES);
}

/** A label's identity for de-duplication: case and spacing do not count. */
function labelKey(label: string): string {
    return label.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Keeps only what is usable from what the agent claims to have learned.
 *
 * The agent rewrites the whole note list every turn rather than appending to
 * it, because a conversation revises itself — "actually it is next week, not
 * this one" has to be able to *change* a note, not add a second one. So this
 * is a replace, not a merge, and the only rules are the bounds: a note needs
 * both halves, each is trimmed and capped, blank values are dropped rather
 * than stored as empty facts, the last write of a label wins, and the list is
 * cut to the ceiling.
 *
 * Nothing here judges whether a note is *true* — it cannot. The Guardian
 * reads every note on the Blueprint before a Credit is spent, which is where
 * a wrong one is caught.
 */
export function acceptNotes(
    proposed: readonly { label?: unknown; value?: unknown }[] | undefined,
): BriefNote[] {
    if (!proposed) return [];
    const byLabel = new Map<string, BriefNote>();
    for (const note of proposed) {
        if (typeof note?.label !== "string") continue;
        if (typeof note?.value !== "string") continue;
        const label = note.label.trim().slice(0, BRIEF_LABEL_MAX_LENGTH);
        const value = note.value.trim().slice(0, BRIEF_VALUE_MAX_LENGTH);
        if (label.length === 0 || value.length === 0) continue;
        // Last write wins: a corrected fact replaces the one it corrects.
        byLabel.delete(labelKey(label));
        byLabel.set(labelKey(label), { label, value });
    }
    return [...byLabel.values()].slice(0, BRIEF_MAX_NOTES);
}

/**
 * The Brief as the Conversation leaves it. The summary falls back to the
 * Situation when the agent did not write one, so a Brief always has the one
 * thing composition cannot do without.
 */
export function acceptBrief(input: {
    summary?: string | null;
    notes?: readonly { label?: unknown; value?: unknown }[];
    /** Every Guardian line joined, used when the agent wrote no summary. */
    fallbackSummary: string;
    /** The Settings as they stand after this turn, if any were ever set. */
    settings?: StorySettings;
}): StoryBrief {
    const written = input.summary?.trim() ?? "";
    const summary = (
        written.length > 0 ? written : input.fallbackSummary.trim()
    ).slice(0, BRIEF_SUMMARY_MAX_LENGTH);
    return {
        summary,
        notes: acceptNotes(input.notes),
        ...(input.settings ? { settings: input.settings } : {}),
    };
}

/** The Brief as prompt lines: what composition is told the story is about. */
export function briefLines(brief: StoryBrief): string[] {
    return [
        `What this story is about: ${brief.summary}`,
        ...(brief.notes.length > 0
            ? [
                  "",
                  "What the parent told us:",
                  ...brief.notes.map(
                      (note) => `- ${note.label}: ${note.value}`,
                  ),
              ]
            : []),
    ];
}

/**
 * Whether there is enough here to plan a Story at all. Deliberately almost
 * nothing: the budget, not the richness, is what ends a Conversation, and a
 * thin Brief makes a thinner book rather than no book. A Guardian who wants
 * more says more and the Blueprint is re-planned for free.
 */
export function briefIsUsable(brief: StoryBrief): boolean {
    return brief.summary.trim().length >= 3;
}
