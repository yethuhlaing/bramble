import { z } from "zod";

import {
    ARC_BEAT_COUNTS,
    ARC_BEAT_ID_PATTERN,
    ARC_LABEL_MAX_LENGTH,
    ARC_LINE_MAX_LENGTH,
} from "./arc";
import { AGENT_REPLY_MAX_LENGTH, type ConversationTurn } from "./conversation";
import {
    settingsLines,
    STORY_SETTING_LABELS,
    storySettingsPatchSchema,
    type StorySettings,
} from "./settings";
import type { SkeletonKind } from "./skeleton";

/**
 * Editing a generated Story by talking (ADR 0012): the Conversation
 * continues after the Preview, and now it can act.
 *
 * The agent is an editor, not an author. A Guardian says "page three is too
 * scary" or "add a bit where the dog comes too" and the agent turns that
 * into **actions** — rewrite this page with this instruction, insert a page
 * here with this plan line, remove that one, change a Story Setting — which
 * the job then carries out through the same writer, the same gates and the
 * same illustrator every page went through the first time. The agent never
 * writes a page's words itself: it writes the plan line, and the page is
 * written from the plan line like every other page.
 *
 * What bounds it: the kind's ceiling on pages (a Short Story at most six, a
 * Full Book at most twelve), a floor of one page, a handful of actions per
 * turn, and the same per-turn gate every Conversation turn meets.
 *
 * Pure: no IO, no vendor imports.
 */

export const EDIT_INSTRUCTION_MAX_LENGTH = 400;
export const EDIT_MAX_ACTIONS_PER_TURN = 6;
export const EDIT_MIN_PAGES = 1;

const pageNumber = z.number().int().min(1);
const instruction = z.string().trim().min(1).max(EDIT_INSTRUCTION_MAX_LENGTH);

/** One thing the agent decided to do to the Story. */
export const editActionSchema = z.discriminatedUnion("kind", [
    z.object({
        kind: z.literal("rewrite_page"),
        pageNumber,
        /** What should be different about this page, in the parent's terms. */
        instruction,
    }),
    z.object({
        kind: z.literal("redraw_page"),
        pageNumber,
        /** What should be different about the picture, if they said. */
        instruction: instruction.optional(),
    }),
    z.object({
        kind: z.literal("insert_page"),
        /** The page this one follows; 0 puts it first. */
        afterPageNumber: z.number().int().min(0),
        label: z.string().trim().min(1).max(ARC_LABEL_MAX_LENGTH),
        /** The plan line the new page is written from, like every page. */
        line: z.string().trim().min(1).max(ARC_LINE_MAX_LENGTH),
    }),
    z.object({
        kind: z.literal("remove_page"),
        pageNumber,
    }),
    z.object({
        kind: z.literal("set_settings"),
        settings: storySettingsPatchSchema,
    }),
]);
export type EditAction = z.infer<typeof editActionSchema>;

/**
 * The agent's whole answer for one turn: the line it says back, and the
 * actions it decided on. An empty action list is an ordinary turn — a
 * question back, or an explanation of what a change would cost.
 */
export const editVerdictSchema = z.object({
    reply: z.string().trim().min(1).max(AGENT_REPLY_MAX_LENGTH),
    actions: z
        .array(editActionSchema)
        .max(EDIT_MAX_ACTIONS_PER_TURN)
        .default([]),
});
export type EditVerdict = z.infer<typeof editVerdictSchema>;

/** The typed output contract for one editing turn. */
export function editSchema() {
    return z.object({
        reply: z.string().min(1).max(AGENT_REPLY_MAX_LENGTH),
        actions: z
            .array(editActionSchema)
            .max(EDIT_MAX_ACTIONS_PER_TURN)
            .optional(),
    });
}

/** What the agent is shown of one page. */
export type EditablePage = {
    pageNumber: number;
    label: string;
    line: string;
    text: string;
};

export type EditContext = {
    child: { name: string; ageBand: string; pronouns: string };
    story: {
        title: string | null;
        kind: SkeletonKind;
        settings: StorySettings;
        pages: readonly EditablePage[];
    };
    /** The telling so far, including the generation-time turns. */
    transcript: readonly ConversationTurn[];
};

/**
 * Which of the agent's actions can actually be carried out on this Story.
 *
 * The agent's numbers cross a model; here they are checked against the
 * pages that exist and the ceiling the kind sets. Actions are applied in
 * order, so page numbers refer to the Story as it stands after the
 * previous action — which is what an agent reading its own list means.
 */
export function acceptEditActions(
    proposed: readonly EditAction[],
    story: { kind: SkeletonKind; pageCount: number },
): {
    accepted: EditAction[];
    refused: { action: EditAction; reason: string }[];
} {
    const accepted: EditAction[] = [];
    const refused: { action: EditAction; reason: string }[] = [];
    const ceiling = ARC_BEAT_COUNTS[story.kind];
    let count = story.pageCount;

    for (const action of proposed) {
        switch (action.kind) {
            case "rewrite_page":
            case "redraw_page":
                if (action.pageNumber > count) {
                    refused.push({ action, reason: "no such page" });
                    continue;
                }
                break;
            case "insert_page":
                if (count >= ceiling) {
                    refused.push({
                        action,
                        reason: `a ${story.kind} story has at most ${ceiling} pages`,
                    });
                    continue;
                }
                if (action.afterPageNumber > count) {
                    refused.push({ action, reason: "no such page" });
                    continue;
                }
                count += 1;
                break;
            case "remove_page":
                if (action.pageNumber > count) {
                    refused.push({ action, reason: "no such page" });
                    continue;
                }
                if (count <= EDIT_MIN_PAGES) {
                    refused.push({
                        action,
                        reason: "a story keeps at least one page",
                    });
                    continue;
                }
                count -= 1;
                break;
            case "set_settings":
                if (
                    Object.values(action.settings).every((v) => v === undefined)
                ) {
                    refused.push({ action, reason: "nothing to change" });
                    continue;
                }
                break;
        }
        accepted.push(action);
    }
    return { accepted, refused };
}

/** A beat id from a label: slug-shaped, unique against what exists. */
export function beatIdFor(label: string, taken: readonly string[]): string {
    const base =
        label
            .toLowerCase()
            .normalize("NFKD")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 48) || "page";
    const safe = ARC_BEAT_ID_PATTERN.test(base) ? base : "page";
    let id = safe;
    for (let suffix = 2; taken.includes(id); suffix += 1) {
        id = `${safe}-${suffix}`;
    }
    return id;
}

/** One line of a Blueprint's arc, as edits see it. */
export type ArcLine = {
    beatId: string;
    label: string;
    line: string;
    source?: "composed" | "authored";
};

/**
 * The arc after a structural action, positionally: inserting after page k
 * puts the new line at index k; removing page n drops index n-1. The
 * returned map says where each OLD page number went (absent: removed), so
 * the page rows can be renumbered to match.
 */
export function applyArcEdit(
    arc: readonly ArcLine[],
    action: Extract<EditAction, { kind: "insert_page" | "remove_page" }>,
): { arc: ArcLine[]; moved: Map<number, number>; insertedAt: number | null } {
    const moved = new Map<number, number>();
    if (action.kind === "remove_page") {
        const next = arc.filter((_, index) => index !== action.pageNumber - 1);
        arc.forEach((_, index) => {
            const old = index + 1;
            if (old < action.pageNumber) moved.set(old, old);
            else if (old > action.pageNumber) moved.set(old, old - 1);
        });
        return { arc: next, moved, insertedAt: null };
    }
    const at = action.afterPageNumber; // index in the new arc
    const inserted: ArcLine = {
        beatId: beatIdFor(
            action.label,
            arc.map((line) => line.beatId),
        ),
        label: action.label,
        line: action.line,
        source: "composed",
    };
    const next = [...arc.slice(0, at), inserted, ...arc.slice(at)];
    arc.forEach((_, index) => {
        const old = index + 1;
        moved.set(old, old <= at ? old : old + 1);
    });
    return { arc: next, moved, insertedAt: at + 1 };
}

/**
 * Which Story Settings change what. A Mood change rewrites the words and
 * redraws the pictures; any other change redraws only. The agent is told
 * this so it can say what a change will cost before doing it.
 */
export function settingsChangeEffect(
    patch: Partial<StorySettings>,
): "none" | "redraw" | "rewrite_and_redraw" {
    const keys = Object.entries(patch)
        .filter(([, v]) => v !== undefined)
        .map(([k]) => k);
    if (keys.length === 0) return "none";
    return keys.includes("mood") ? "rewrite_and_redraw" : "redraw";
}

export const EDIT_SYSTEM = [
    "You are the editor's voice of a children's picture-book product. A parent has read the book made for their child and is telling you what to change. You act by returning actions; you never write the book's words yourself.",
    "",
    "Each turn, do two things: write one short, warm line back to the parent (a confirmation of what you are about to do, a question when you are not sure which page they mean, or a plain account of what a change would cost), and list the actions to carry out.",
    "",
    "The actions you can take:",
    "- rewrite_page: a page's words are written again with your instruction applied. Say what should be different in the parent's own terms. The picture is drawn again too.",
    "- redraw_page: only the picture is drawn again, with an optional instruction.",
    "- insert_page: a new page after the given one (0 means first), with a short label and ONE plan sentence saying what happens on it for this child — the real names, the real details. The page's words are then written from that sentence exactly as every other page was. The parent says 'add a scene' or 'add more'; you decide where it goes and write its plan line.",
    "- remove_page: a page is taken out and the rest close up.",
    "- set_settings: change how the book looks — format (tall/wide/square page), mood, setting (where the pictures live), light, season. Changing light, season, setting or format redraws every picture; changing mood rewrites every page and redraws every picture. Before doing one of these, tell the parent what it will redo and ask; do it only when they have said yes.",
    "",
    "Rules:",
    "- Act on what they asked and nothing more. One page at a time unless they clearly meant several.",
    "- Never exceed the page ceiling you are given; never remove the last page. If they ask for more than the ceiling allows, say so and offer to rewrite a page instead.",
    "- Page numbers refer to the book as it stands when you act, in the order of your actions.",
    "- A plan line is a sentence about the page, never the page's words, never dialogue, under 200 characters. No moral, no lesson.",
    "- Never mention actions, machinery, briefs or settings by name to the parent; speak about the book.",
    "- If what they ask is unsafe or not something a child's book should hold, say so kindly and take no action.",
    "- When they are just chatting or thanking you, reply warmly and take no action.",
].join("\n");

export function editPrompt(input: EditContext): string {
    const { child, story, transcript } = input;
    const ceiling = ARC_BEAT_COUNTS[story.kind];
    const lines: string[] = [
        `The child: ${child.name}, ${child.pronouns}, age band ${child.ageBand}.`,
        `The book: "${story.title ?? "untitled"}", a ${story.kind} story with ${story.pages.length} pages (at most ${ceiling}).`,
        "",
        "How it looks and feels now:",
        ...settingsLines(story.settings),
        `(Setting values you may use — format: ${Object.keys(STORY_SETTING_LABELS.format.values).join(", ")}; mood: ${Object.keys(STORY_SETTING_LABELS.mood.values).join(", ")}; setting: ${Object.keys(STORY_SETTING_LABELS.setting.values).join(", ")}; light: ${Object.keys(STORY_SETTING_LABELS.light.values).join(", ")}; season: ${Object.keys(STORY_SETTING_LABELS.season.values).join(", ")}.)`,
        "",
        "The pages as they stand:",
    ];
    for (const p of story.pages) {
        lines.push(
            `${p.pageNumber}. ${p.label} — plan: ${p.line}`,
            `   words: ${p.text.replace(/\s+/g, " ").trim()}`,
        );
    }
    lines.push("", "The conversation so far:");
    for (const turn of transcript) {
        lines.push(
            `${turn.role === "guardian" ? "Parent" : "You"}: ${turn.text}`,
        );
    }
    return lines.join("\n");
}
