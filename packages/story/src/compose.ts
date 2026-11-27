import { z } from "zod";

import type { IntakeAnswers, IntakeQuestion } from "./intake";
import type { MappableScenario } from "./mapping";
import {
    detectCrisis,
    findSensitivityViolations,
    type Sensitivities,
} from "./safety";
import type { ConversationTurn } from "./conversation";

/**
 * Composition (E17.5, revised): the Blueprint is *written*, not looked up.
 *
 * Until now the plan a Guardian confirmed was the pinned Skeleton printed
 * out — the same six stock sentences for every child with the same Scenario.
 * It read like a lookup because it was one. This module is the agentic half:
 * after the Conversation settles a Scenario, the agent writes one plan line
 * per Beat, about *this* child, from what the Guardian actually said.
 *
 * ADR 0006 holds, because composition is bounded on every axis that matters:
 *
 *   - the Scenario is still resolved from the catalogue by the same
 *     threshold — composition never chooses one;
 *   - the arc is still the pinned Skeleton. The beats, their order and their
 *     clinical guidance are authored; the schema is keyed to the Skeleton's
 *     own beat ids, so a beat cannot be invented, dropped or reordered;
 *   - a composed line is a *plan* for a page, never its prose. It is capped
 *     short, stripped of template syntax, and re-checked against the Child's
 *     Sensitivities and Crisis Routing before it is shown or used;
 *   - any line that fails falls back to the authored one, per beat. A bad
 *     composition degrades to today's Blueprint rather than to nothing.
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

/**
 * The typed output contract for one composition, against one Skeleton.
 *
 * `beatId` is an enum of the pinned Skeleton's own ids and the array is
 * exactly as long as the Skeleton, so "invent a beat", "drop a beat" and
 * "write seven" are all inexpressible. Order is restored by `acceptComposed`
 * regardless of what the model returns, so reordering is inexpressible too.
 */
export function compositionSchemaFor(beatIds: readonly string[]) {
    return z.object({
        beats: z
            .array(
                z.object({
                    beatId: z.enum(beatIds as [string, ...string[]]),
                    line: z.string().min(1).max(COMPOSE_LINE_MAX_LENGTH),
                }),
            )
            .length(beatIds.length),
    });
}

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

        const line = raw.trim();
        if (line.length === 0) return reject("empty");
        if (line.length > COMPOSE_LINE_MAX_LENGTH) return reject("too-long");
        if (TEMPLATE_SYNTAX.test(line)) return reject("template");

        if (sensitivities) {
            const terms = findSensitivityViolations(line, sensitivities);
            if (terms.length > 0) return reject("sensitive", terms);
        }
        if (detectCrisis(line).crisis) return reject("crisis");

        return { beatId: step.beatId, line, source: "composed" };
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

/* ------------------------------------------------------------------ the prompt */

/**
 * What the composing agent is. A planner, not an author: it writes what
 * happens on each page for this child, in the order the Skeleton fixes,
 * and it never writes the page.
 */
export const COMPOSE_SYSTEM = [
    "You are planning a therapeutic picture book for one specific child, from what their parent has told you.",
    "",
    "The book's shape is already fixed by a clinician: a numbered list of beats, in order, each with the job it must do. You cannot add a beat, remove one, or change the order.",
    "",
    "For every beat, write ONE short sentence saying what happens on that page for THIS child — the real names, the real situation, the real detail the parent gave you. Write it as a plan a parent would read and recognise, not as the page's words.",
    "",
    "Rules:",
    "- Keep each line under 200 characters. One sentence.",
    "- Use what the parent actually said. Do not invent events they did not describe.",
    "- Keep each beat doing its clinical job. The job is given; your line is how it looks for this child.",
    "- Never write the book's prose, dialogue or narration. No quotation marks around story text.",
    "- Never mention beats, skeletons, scenarios, slots or any machinery.",
    "- Plain, warm and concrete. A parent should read the list and think: yes, that is my child's week.",
].join("\n");

export type ComposePromptInput = {
    child: {
        name: string;
        ageBand: string;
        pronouns: string;
        /** Who may appear, as the Blueprint lists them. */
        cast: readonly string[];
    };
    scenario: Pick<MappableScenario, "slug" | "title"> & { blurb: string };
    /**
     * The arc to plan over: each Beat's id, its human label and its authored
     * line. The authored line *is* the Beat's clinical job stated in words,
     * so the agent is rewriting something concrete rather than guessing at a
     * shape it cannot see.
     */
    arc: readonly {
        beatId: string;
        label: string;
        authored: string;
    }[];
    /** Everything the Guardian said, in their words. Empty for a template. */
    transcript?: readonly ConversationTurn[];
    /** The Situation, when there is no transcript to show. */
    situation?: string;
    questions: readonly IntakeQuestion[];
    answers: IntakeAnswers;
    /**
     * A Guardian's correction of a Blueprint they have already seen, with
     * the composition it corrects. Present only on a revision.
     */
    revision?: {
        instruction: string;
        current: readonly { beatId: string; line: string }[];
    };
};

export function composePrompt(input: ComposePromptInput): string {
    const { child, scenario, arc, transcript, situation, questions, answers } =
        input;
    const labels = new Map(questions.map((q) => [q.key, q.label]));

    const lines: string[] = [
        `The child: ${child.name}, ${child.pronouns}, age band ${child.ageBand}.`,
        `Who may appear: ${child.cast.join(", ")}.`,
        "",
        `The book: ${scenario.title} — ${scenario.blurb}`,
        "",
    ];

    if (transcript && transcript.length > 0) {
        lines.push("What the parent told you:");
        for (const turn of transcript) {
            lines.push(
                `${turn.role === "guardian" ? "Parent" : "You"}: ${turn.text}`,
            );
        }
        lines.push("");
    } else if (situation && situation.trim().length > 0) {
        lines.push("What the parent told you:", situation.trim(), "");
    } else {
        lines.push(
            "The parent has not described anything beyond their answers below, so plan from those and the child's profile alone. Stay close to the authored line where you have nothing specific to add.",
            "",
        );
    }

    const answered = Object.entries(answers);
    if (answered.length > 0) {
        lines.push("What they answered:");
        for (const [key, value] of answered) {
            const shown =
                typeof value === "boolean" ? (value ? "yes" : "no") : value;
            lines.push(`- ${labels.get(key) ?? key}: ${shown}`);
        }
        lines.push("");
    }

    lines.push(
        "The beats, in order. Each one shows the generic page a clinician authored — that is the job this page must still do. Write one line for each, by id, doing that same job for this child:",
    );
    arc.forEach((step, index) => {
        lines.push(
            `${index + 1}. ${step.beatId} — ${step.label}`,
            `   generic: ${step.authored}`,
        );
    });

    if (input.revision) {
        lines.push(
            "",
            "You already planned this book and the parent has read it. Your plan was:",
        );
        for (const step of input.revision.current) {
            lines.push(`- ${step.beatId}: ${step.line}`);
        }
        lines.push(
            "",
            `They asked for this change: "${input.revision.instruction}"`,
            "Rewrite the whole plan with that change applied. Keep everything they did not ask you to change as close to your previous plan as you can.",
        );
    }

    return lines.join("\n");
}
