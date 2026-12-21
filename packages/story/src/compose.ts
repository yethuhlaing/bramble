import { z } from "zod";

import { briefLines, type StoryBrief } from "./brief";
import {
    detectCrisis,
    findSensitivityViolations,
    type Sensitivities,
} from "./safety";
import type { ConversationTurn } from "./conversation";
import { HARD_FEELING, SHAPES, type ShapeId } from "./shape";
import type { SkeletonKind } from "./skeleton";

/**
 * Composition (E17.5, revised): the Blueprint is *written*, not looked up.
 *
 * Until now the plan a Guardian confirmed was the pinned Skeleton printed
 * out — the same six stock sentences for every child with the same Scenario.
 * It read like a lookup because it was one. This module is the agentic half:
 * the agent reads the Brief the Conversation gathered and writes the plan —
 * the working title, and one line per page — about *this* child, from what
 * the Guardian actually said.
 *
 * Under ADR 0009 the arc is composed too (`arc.ts`), so this module is no
 * longer rewriting authored prose. What bounds it:
 *
 *   - the page count is exact and set by the kind, so a Short Story is a
 *     complete arc in six pages and never a long one cut off (ADR 0004);
 *   - a composed line is a *plan* for a page, never its prose. It is capped
 *     short, stripped of template syntax, and re-checked against the Child's
 *     Sensitivities and Crisis Routing before it is shown or used;
 *   - any line that fails falls back to its position in the plain arc
 *     (`fallbackArc`), per page. A bad composition degrades to a plain,
 *     serviceable Blueprint rather than to an error a Guardian must read.
 *
 * The lines are load-bearing: `buildPagePlan` carries each one into its
 * page's prompt as a steer, which is what makes correcting the Blueprint
 * change the Book instead of changing a caption about it.
 *
 * Pure: no IO, no vendor imports. The router makes the one model call.
 */

/** A plan line is a sentence about a page, never the page. */
export const COMPOSE_LINE_MAX_LENGTH = 200;

/** What a Guardian may type to revise a composed Blueprint. */
export const REVISION_MAX_LENGTH = 300;
export const revisionSchema = z.string().trim().min(1).max(REVISION_MAX_LENGTH);

/** One Beat as the agent plans it. */
export const composedBeatSchema = z.object({
    beatId: z.string().min(1),
    line: z.string().trim().min(1).max(COMPOSE_LINE_MAX_LENGTH),
});
export type ComposedBeat = z.infer<typeof composedBeatSchema>;

/** The whole composition, as it travels between client, router and Story. */
export const compositionSchema = z.array(composedBeatSchema).min(1).max(12);
export type Composition = z.infer<typeof compositionSchema>;

/** One step of the arc after composition: which line won, and why. */
export type ComposedArcStep = {
    beatId: string;
    line: string;
    /** "composed" when the agent's line survived; "authored" when it did not. */
    source: "composed" | "authored";
};

export type ComposeRejection = {
    beatId: string;
    reason:
        "missing" | "empty" | "too-long" | "template" | "sensitive" | "crisis";
    /** The Sensitivities terms matched, when that is why. Audit only. */
    terms?: string[];
};

export type AcceptComposedInput = {
    /**
     * The authored arc in Skeleton order: the fixed line each Beat carries
     * today, which is both the fallback and the order of the result.
     */
    authored: readonly { beatId: string; line: string }[];
    /** What the agent returned. Untrusted: it may be partial or absent. */
    proposed: readonly { beatId: string; line: string }[] | undefined;
    /** The Child's declared Sensitivities. A hard block, per beat. */
    sensitivities?: Sensitivities;
};

export type AcceptComposedResult = {
    arc: ComposedArcStep[];
    rejected: ComposeRejection[];
    /** Whether any line in the arc is the agent's. */
    composed: boolean;
};

/** Template syntax in a plan line would be rendered, so it is never allowed. */
const TEMPLATE_SYNTAX = /\{\{|\}\}/;

/** Why one line failed its gate, or null when it passed. */
export type LineRejection = {
    reason: ComposeRejection["reason"];
    /** The Sensitivities terms matched, when that is why. Audit only. */
    terms?: string[];
};

/**
 * The gate every planned line passes before a Guardian sees it or a page is
 * written from it, in order: it is not blank, it is short enough to be a
 * plan rather than prose, it carries no template syntax, it names nothing
 * on the Child's Sensitivities, and it trips no Crisis signal.
 *
 * One function, because Arc lines, the premise and the Takeaway are all
 * checked "exactly as Arc lines are" (SM3), and three copies of a safety
 * rule are three safety rules.
 */
export function lineRejection(
    raw: string,
    options: { maxLength: number; sensitivities?: Sensitivities },
): LineRejection | null {
    const line = raw.trim();
    if (line.length === 0) return { reason: "empty" };
    if (line.length > options.maxLength) return { reason: "too-long" };
    if (TEMPLATE_SYNTAX.test(line)) return { reason: "template" };
    if (options.sensitivities) {
        const terms = findSensitivityViolations(line, options.sensitivities);
        if (terms.length > 0) return { reason: "sensitive", terms };
    }
    if (detectCrisis(line).crisis) return { reason: "crisis" };
    return null;
}

/**
 * Keeps only the composed lines fit to show a Guardian and to steer a page,
 * in the Skeleton's order, one per Beat.
 *
 * The gate per line, in order: it exists, it is not blank, it is short enough
 * to be a plan rather than prose, it carries no template syntax, it names
 * nothing on the Child's Sensitivities, and it trips no Crisis signal. A
 * line that fails any of those is not an error — the authored line takes its
 * place and the reason is recorded, so a Guardian always has a complete arc
 * and the audit log always says which parts the agent wrote.
 */
export function acceptComposed(
    input: AcceptComposedInput,
): AcceptComposedResult {
    const { authored, proposed, sensitivities } = input;
    const byBeat = new Map<string, string>();
    for (const entry of proposed ?? []) {
        // First write wins: a duplicated beat cannot overwrite its own line.
        if (!byBeat.has(entry.beatId)) {
            byBeat.set(entry.beatId, entry.line);
        }
    }

    /**
     * No composition was attempted at all — a template Blueprint, or a
     * composing call that failed — so there is nothing to reject. Only a
     * composition that was attempted and came back short is a signal.
     */
    const attempted = byBeat.size > 0;

    const rejected: ComposeRejection[] = [];
    const arc = authored.map((step): ComposedArcStep => {
        const fallback: ComposedArcStep = {
            beatId: step.beatId,
            line: step.line,
            source: "authored",
        };
        const reject = (
            reason: ComposeRejection["reason"],
            terms?: string[],
        ) => {
            if (attempted) {
                rejected.push({
                    beatId: step.beatId,
                    reason,
                    ...(terms ? { terms } : {}),
                });
            }
            return fallback;
        };

        const raw = byBeat.get(step.beatId);
        if (raw === undefined) return reject("missing");

        const failed = lineRejection(raw, {
            maxLength: COMPOSE_LINE_MAX_LENGTH,
            sensitivities,
        });
        if (failed) return reject(failed.reason, failed.terms);

        return { beatId: step.beatId, line: raw.trim(), source: "composed" };
    });

    return {
        arc,
        rejected,
        composed: arc.some((step) => step.source === "composed"),
    };
}

/**
 * The composition as the engine consumes it: a steer per Beat, by id.
 * Authored steps are left out — a page whose plan is the authored line needs
 * no steer, because that line is already its template.
 */
export function steersFrom(
    arc: readonly {
        beatId: string;
        line: string;
        /** Optional so a Blueprint read back from a Story row fits as it is. */
        source?: string;
    }[],
): Record<string, string> {
    const steers: Record<string, string> = {};
    for (const step of arc) {
        if (step.source === "composed") {
            steers[step.beatId] = step.line;
        }
    }
    return steers;
}

/**
 * The composition as the engine consumes it: a steer per Beat, by id.
 *
 * Every line is a steer for a composed Story, including a line that fell
 * back. A composed page has no authored template — its Variant is a bare
 * slot — so the line is the only thing the page's prompt has to go on, and
 * leaving a fallback line out would generate a page about nothing.
 */
export function arcSteers(
    arc: readonly { beatId: string; line: string }[],
): Record<string, string> {
    const steers: Record<string, string> = {};
    for (const step of arc) {
        steers[step.beatId] = step.line;
    }
    return steers;
}

/* ------------------------------------------------------------------ the prompt */

/**
 * What the composing agent is. A planner, not an author: it decides what
 * happens on each page of this child's book, and it never writes the page.
 *
 * It writes the arc itself (ADR 0009) and, since SM3, chooses the book's
 * Shape and writes its premise and Takeaway. The one thing it does not
 * choose is how many pages there are: the count is fixed by the kind, so a
 * Short Story is always a complete arc in six pages rather than a long one
 * cut off (ADR 0004).
 *
 * The instructions depend on the Shapes it may choose from. ADR 0009's
 * prompt said "never a lesson" and "do not invent events" of every book;
 * that now holds for Hard feeling alone, deliberately. A Story held to Hard
 * feeling by the heavy-topic lock is composed with Hard feeling's rules
 * only, which are ADR 0009's, word for word in intent.
 */
export function composeSystem(shapes: readonly ShapeId[]): string {
    const allowed = shapes.length > 0 ? shapes : [HARD_FEELING];
    const choosing = allowed.length > 1;
    const inventive = allowed.filter((id) => SHAPES[id].allowsInvention);

    return [
        "You are planning a therapeutic picture book for one specific child, from what their parent has told you.",
        "",
        "You decide what the book is: its shape (the kind of story it is), its working title, a one-sentence premise, and what happens on each page. The number of pages is fixed and given to you. Plan a complete story in exactly that many pages — never a long story cut short.",
        "",
        "For every page, write: a short label (a few words, like a chapter heading), and ONE sentence saying what happens on that page for THIS child — the real names, the real situation, the real details the parent gave you. Write it as a plan a parent would read and recognise, not as the page's words.",
        "",
        ...(choosing
            ? [
                  `Choose the one shape that fits what the parent described: ${allowed.join(", ")}.`,
                  "If the parent described a death or loss, a serious illness, a separation, anything near abuse, or a fear that frightens the child, always choose hard_feeling.",
                  "",
              ]
            : [
                  `This book's shape is ${allowed[0]}. Use exactly that shape.`,
                  "",
              ]),
        ...allowed.flatMap((id) => shapeSection(id, choosing)),
        ...(inventive.length > 0 ? inventiveRules(inventive, choosing) : []),
        "Rules for every book:",
        "- One sentence per page, under 200 characters.",
        "- The premise: one sentence, under 200 characters, saying what this book is about for this child. A plan, not the book's words.",
        "- Never write the book's prose, dialogue or narration. No quotation marks around story text.",
        "- Never mention beats, plans, slots, pages, shapes or any machinery inside a line.",
        "- Page ids are lowercase words joined by hyphens, and each is used once.",
        "- Plain, warm and concrete. A parent should read the list and think: yes, that is my child's week.",
        "- The title: four words or fewer, concrete, something a child would say. No colon, no subtitle. The child's name may be in it.",
        '- Only the people listed under "Who may appear" get names. Anyone else is unnamed and in the background.',
        "- Keep every page inside what a child of this age band meets in a normal week: nothing abstract, nothing they have not seen.",
        "- Never go near a topic the parent has asked you to avoid. Do not hint at it, do not mention avoiding it.",
    ].join("\n");
}

/** One Shape's own instructions: its movement, its rules, its page slots. */
function shapeSection(id: ShapeId, choosing: boolean): string[] {
    const shape = SHAPES[id];
    const heading = choosing
        ? `If you choose ${id} — ${shape.movement}`
        : `${id} — ${shape.movement}`;
    const slots = (kind: SkeletonKind) =>
        shape.arcs[kind].map((beat) => beat.label.toLowerCase()).join("; ");
    const body =
        id === HARD_FEELING
            ? [
                  "What makes it a therapeutic book rather than a nice one. Open in the child's ordinary world before anything changes, so there is something to be moved from. Let the hard feeling be named plainly and do not argue with it, fix it early, or have an adult explain it away. Let the child be met in the feeling by someone who stays. Let the child do something small and possible, not something brave. End in a new ordinary that holds them — never a lesson, never a promise that the hard thing has gone.",
                  "- Use what the parent actually said. Do not invent events they did not describe. Where you need a detail they did not give, keep it small and ordinary.",
                  "- Never include a moral, a lesson, or a sentence telling the child how to feel.",
                  '- The takeaway is always an empty string ("").',
              ]
            : [];
    return [
        heading,
        ...body,
        `- For 6 pages, in order: ${slots("short")}.`,
        `- For 12 pages, in order: ${slots("full")}.`,
        "",
    ];
}

/** What every Shape that may invent shares. */
function inventiveRules(ids: readonly ShapeId[], choosing: boolean): string[] {
    return [
        choosing ? `If you choose ${ids.join(", ")}:` : "For this shape:",
        "- The child wants something, is stopped, fails once, and gets there. Something has to happen: a first try that does not work, an idea or some help, a win.",
        "- You may invent small plot events to make that happen. Keep the real names, people, situation and details the parent gave; invent around them, never instead of them.",
        "- The takeaway: one short thought, under 120 characters, in words the child could say to themselves. The hero will say or think it on the last page. Never a rule from an adult, never a lecture.",
        "",
    ];
}

export type ComposePromptInput = {
    child: {
        name: string;
        ageBand: string;
        pronouns: string;
        /** Who may appear, as the Blueprint lists them. */
        cast: readonly string[];
    };
    /** What the Conversation learned, or what a Template prefilled. */
    brief: StoryBrief;
    /** How many pages this kind of Story has. The arc must be exactly this long. */
    beatCount: number;
    /**
     * The Child's declared topics to avoid, told to the agent up front so a
     * line is planned around them rather than planned and then rejected by
     * `acceptComposed`. Topics only: listing trigger words invites them.
     */
    avoidTopics?: readonly string[];
    /** Everything the Guardian said, in their words. Empty for a Template. */
    transcript?: readonly ConversationTurn[];
    /**
     * A Guardian's correction of a Blueprint they have already seen, with
     * the plan it corrects. Present only on a revision.
     */
    revision?: {
        instruction: string;
        current: readonly { id: string; label: string; line: string }[];
        /** The Storyline the parent read with that plan, when there was one. */
        storyline?: {
            shape: string;
            premise: string;
            takeaway: string | null;
        };
    };
};

export function composePrompt(input: ComposePromptInput): string {
    const { child, brief, beatCount, transcript } = input;

    const lines: string[] = [
        `The child: ${child.name}, ${child.pronouns}, age band ${child.ageBand}.`,
        `Who may appear: ${child.cast.join(", ")}.`,
        "",
        ...briefLines(brief),
        "",
    ];

    const avoid = (input.avoidTopics ?? [])
        .map((t) => t.trim())
        .filter(Boolean);
    if (avoid.length > 0) {
        lines.push(
            `Topics the parent has asked you to avoid: ${avoid.join(", ")}.`,
            "",
        );
    }

    if (transcript && transcript.length > 0) {
        lines.push("The conversation it came from:");
        for (const turn of transcript) {
            lines.push(
                `${turn.role === "guardian" ? "Parent" : "You"}: ${turn.text}`,
            );
        }
        lines.push("");
    }

    lines.push(
        `Plan this book in exactly ${beatCount} pages, in order, each with an id, a label and one sentence.`,
    );

    if (input.revision) {
        lines.push(
            "",
            "You already planned this book and the parent has read it. Your plan was:",
        );
        const storyline = input.revision.storyline;
        if (storyline) {
            lines.push(
                `Shape: ${storyline.shape}. Premise: ${storyline.premise}${
                    storyline.takeaway ? ` Takeaway: ${storyline.takeaway}` : ""
                }`,
            );
        }
        for (const step of input.revision.current) {
            lines.push(`- ${step.id} (${step.label}): ${step.line}`);
        }
        lines.push(
            "",
            `They asked for this change: "${input.revision.instruction}"`,
            "Rewrite the whole plan with that change applied. Keep everything they did not ask you to change as close to your previous plan as you can, ids included.",
        );
    }

    return lines.join("\n");
}
