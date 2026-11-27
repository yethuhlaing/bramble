import { z } from "zod";

import {
    intakeAnswerProblem,
    type IntakeAnswers,
    type IntakeQuestion,
} from "./intake";
import {
    MAPPING_ALTERNATIVE_COUNT,
    SITUATION_MAX_LENGTH,
    type MappableScenario,
    type MappingResolution,
    type RankedScenario,
    type StoryMapping,
} from "./mapping";

/**
 * The Conversation: the Composer as a conversation rather than a box and a
 * shelf of covers (E17.1, revised).
 *
 * A Guardian types what is going on and the product *talks back* — one short
 * question at a time, in its own words, until it knows which Scenario this
 * is and has the answers its Intake needs. They never pick a cover and never
 * fill in a form. The shelf survives only as the fallback when the
 * conversation cannot get there.
 *
 * ADR 0006 is unchanged and this module is what keeps it true. The
 * conversation widens the *door*, not the model's authority:
 *
 *   - the Scenario is still chosen from the catalogue, never invented — the
 *     same `resolveMapping` and the same threshold decide it;
 *   - the agent may only *rephrase* the Scenario's authored Intake
 *     questions, and every answer it claims to have heard is re-validated
 *     here against the authored question before it counts;
 *   - the arc is still the pinned Skeleton. Nothing here touches a Beat.
 *
 * Pure: no IO, no vendor imports. The router runs moderation and Crisis
 * Routing on every Guardian turn, makes the one model call, and hands the
 * verdict to `decideConversation`, which decides what happens next.
 */

/* ------------------------------------------------------------- the transcript */

export const CONVERSATION_ROLES = ["guardian", "agent"] as const;
export const conversationRoleSchema = z.enum(CONVERSATION_ROLES);
export type ConversationRole = z.infer<typeof conversationRoleSchema>;

/** One line of the transcript. A Guardian's line is bounded like a Situation. */
export const conversationTurnSchema = z.object({
    role: conversationRoleSchema,
    text: z.string().trim().min(1).max(SITUATION_MAX_LENGTH),
});
export type ConversationTurn = z.infer<typeof conversationTurnSchema>;

/**
 * How many questions the agent may ask before the conversation is handed
 * over to the shelf. A product limit, not a model one: an adult at the end
 * of a hard day will answer three or four questions and then want the book.
 * Counted in Guardian turns, so the opening line counts as the first.
 */
export const MAX_GUARDIAN_TURNS = 5;

/** A transcript long enough to be worth sending, and short enough to bound cost. */
export const conversationTranscriptSchema = z
    .array(conversationTurnSchema)
    .min(1)
    .max(MAX_GUARDIAN_TURNS * 2);
export type ConversationTranscript = z.infer<
    typeof conversationTranscriptSchema
>;

/** What the Guardian has said so far, in order. */
export function guardianTurns(
    transcript: readonly ConversationTurn[],
): ConversationTurn[] {
    return transcript.filter((turn) => turn.role === "guardian");
}

/**
 * The whole Situation, for the Story's record: every Guardian line joined.
 * A Story still records a Situation verbatim (E17.1) — a conversation just
 * means it arrived in pieces. Clamped to the Situation's own limit so what
 * is stored is always a valid Situation.
 */
export function situationFrom(transcript: readonly ConversationTurn[]): string {
    return guardianTurns(transcript)
        .map((turn) => turn.text)
        .join(" ")
        .slice(0, SITUATION_MAX_LENGTH)
        .trim();
}

/* ----------------------------------------------------------- what the model says */

/** The agent's reply: one short line. Long enough to ask, too short to author. */
export const AGENT_REPLY_MAX_LENGTH = 240;

/**
 * The model's whole answer for one turn. It does three things at once —
 * ranks the catalogue, says which authored questions it has now heard the
 * answer to, and writes the next thing to say — because they are one
 * judgement about the same transcript, and splitting them would pay for the
 * transcript three times.
 *
 * `answers` is deliberately loose here: the per-Scenario typed contract is
 * built by `conversationSchemaFor`, and whatever survives that is still
 * re-checked by `acceptHeard`.
 */
export const conversationVerdictSchema = z.object({
    /** Ranked Scenarios, best first. Constrained to the catalogue by the caller. */
    candidates: z
        .array(
            z.object({
                slug: z.string().min(1),
                confidence: z.number().min(0).max(1),
            }),
        )
        .min(1)
        .max(3),
    /** The authored questions the transcript now answers, by key. */
    answers: z.record(z.string(), z.unknown()).default({}),
    /** The next thing to say: a question, or the line that closes the intake. */
    reply: z.string().trim().min(1).max(AGENT_REPLY_MAX_LENGTH),
    /** The model's own view that it has enough. Advisory — `decide` rules. */
    enough: z.boolean().default(false),
});
export type ConversationVerdict = z.infer<typeof conversationVerdictSchema>;

/**
 * The typed output contract for one turn, against one candidate set and one
 * Scenario's authored questions.
 *
 * Both of the model's freedoms are closed at the schema level, exactly as
 * Mapping closes its one: `slug` is an enum of the live catalogue, so an
 * invented Scenario cannot be expressed; and each answer is typed by its
 * authored question, so a select cannot be answered in words the Scenario
 * does not use. `reply` is capped, so the agent cannot start writing the
 * story in the chat.
 */
export function conversationSchemaFor(
    slugs: readonly string[],
    questions: readonly IntakeQuestion[],
) {
    const slugEnum = z.enum(slugs as [string, ...string[]]);
    const answers = z.object(
        Object.fromEntries(
            questions.map((question) => {
                const value =
                    question.type === "boolean"
                        ? z.boolean()
                        : question.type === "select"
                          ? z.enum(question.options as [string, ...string[]])
                          : z.string();
                return [question.key, value.nullable().optional()];
            }),
        ),
    );
    return z.object({
        candidates: z
            .array(
                z.object({
                    slug: slugEnum,
                    confidence: z.number().min(0).max(1),
                }),
            )
            .min(1)
            .max(3),
        answers: answers.optional(),
        reply: z.string().min(1).max(AGENT_REPLY_MAX_LENGTH),
        enough: z.boolean().optional(),
    });
}

/**
 * Keeps only what the agent claims to have heard that would pass Intake
 * validation for its question — the same rule `acceptPrefill` applies to a
 * one-shot Situation, applied every turn.
 *
 * The agent is a listener, not an author: a question it did not actually
 * hear answered is simply unanswered, and gets asked.
 */
export function acceptHeard(
    questions: readonly IntakeQuestion[],
    proposed: Record<string, unknown> | undefined,
): IntakeAnswers {
    const accepted: IntakeAnswers = {};
    if (!proposed) return accepted;
    for (const question of questions) {
        const value = proposed[question.key];
        if (value === undefined || value === null) continue;
        if (value === "") continue;
        if (intakeAnswerProblem(question, value) === undefined) {
            accepted[question.key] = value as string | boolean;
        }
    }
    return accepted;
}

/** The authored questions still unanswered, in authored order. */
export function outstandingQuestions(
    questions: readonly IntakeQuestion[],
    answers: IntakeAnswers,
): IntakeQuestion[] {
    return questions.filter((question) => answers[question.key] === undefined);
}

/** Whether every *required* authored question has an accepted answer. */
export function requiredAnswered(
    questions: readonly IntakeQuestion[],
    answers: IntakeAnswers,
): boolean {
    return questions.every(
        (question) => !question.required || answers[question.key] !== undefined,
    );
}

/* ------------------------------------------------------------------- the decision */

export type ConversationDecision =
    /** Keep talking: the agent's line, and what it understands so far. */
    | {
          kind: "asking";
          reply: string;
          /** The best Scenario so far — never shown as a choice, only used. */
          leading: RankedScenario | null;
          answers: IntakeAnswers;
          /** What is still unanswered, for the "we still need" affordance. */
          outstanding: IntakeQuestion[];
          /** Guardian turns left before the shelf takes over. */
          turnsLeft: number;
      }
    /** Enough: this is the Scenario, these are the answers, show the Blueprint. */
    | {
          kind: "ready";
          scenario: RankedScenario;
          answers: IntakeAnswers;
          mapping: StoryMapping;
          /** The closing line, shown above the Blueprint. */
          reply: string;
      }
    /**
     * The conversation ran its budget without landing on a Scenario. The
     * shelf is the fallback, not the front door: the nearest two covers and
     * a plain "none of these" (17.8), exactly as an uncertain Mapping does.
     */
    | {
          kind: "stuck";
          best: RankedScenario;
          alternatives: RankedScenario[];
          answers: IntakeAnswers;
          reply: string;
      };

export type DecideConversationInput = {
    /**
     * The Scenario as Mapping resolves it, or null when nothing the model
     * named is in the catalogue. The caller resolves it, because it also
     * needs the resolved row to know which questions are in play.
     */
    resolved: MappingResolution | null;
    /** The live catalogue, for the fallback when nothing resolved. */
    catalogue: readonly MappableScenario[];
    /** The resolved Scenario's authored questions. Empty when none resolved. */
    questions: readonly IntakeQuestion[];
    /**
     * Every answer accepted so far, **already validated against the
     * questions above** with `acceptHeard`. The decision never accepts an
     * answer itself: by the time it runs, the only question left is whether
     * there are enough of them.
     */
    answers: IntakeAnswers;
    /** The agent's line for this turn. */
    reply: string;
    /** How many Guardian lines the transcript holds, including the latest. */
    guardianTurnCount: number;
    maxTurns?: number;
};

/** The Mapping a Conversation records when it settles on a Scenario. */
export function conversationMapping(scenario: RankedScenario): StoryMapping {
    return {
        source: "composer",
        scenarioId: scenario.id,
        slug: scenario.slug,
        confidence: scenario.confidence,
        overridden: false,
        proposedSlug: scenario.slug,
    };
}

/**
 * What happens after one Guardian turn.
 *
 * The rule, in order:
 *
 *  1. Nothing resolved at all — the model named only Scenarios that are not
 *     in the catalogue — and the shelf takes over. An invented Scenario can
 *     never be chosen (ADR 0006), so there is nothing else to do with it.
 *  2. Confident *and* every required authored question answered: the
 *     conversation is over and the Blueprint is next, where a Guardian still
 *     confirms or corrects before a Credit is spent (17.6).
 *  3. The budget is spent: confident goes to the Blueprint anyway — the
 *     Scenario is known, and sending someone back to a shelf after five
 *     questions would be the worst possible end — and unconfident goes to
 *     the shelf with the nearest two.
 *  4. Otherwise the agent asks its next question.
 *
 * Note what rule 2 does *not* consult: the model's own view that it has
 * heard enough. The agent is a listener, and a listener does not get to
 * decide when the listening is done.
 */
export function decideConversation(
    input: DecideConversationInput,
): ConversationDecision {
    const {
        resolved,
        catalogue,
        questions,
        answers,
        reply,
        guardianTurnCount,
        maxTurns = MAX_GUARDIAN_TURNS,
    } = input;

    const spent = guardianTurnCount >= maxTurns;

    if (!resolved) {
        // The shelf still offers the nearest covers rather than nothing
        // (17.8), even when the nearest is only "the first live Scenario".
        const [first, ...rest] = catalogue;
        if (!first) {
            return {
                kind: "asking",
                reply,
                leading: null,
                answers,
                outstanding: outstandingQuestions(questions, answers),
                turnsLeft: Math.max(0, maxTurns - guardianTurnCount),
            };
        }
        return {
            kind: "stuck",
            best: { ...first, confidence: 0 },
            alternatives: rest
                .slice(0, MAPPING_ALTERNATIVE_COUNT)
                .map((row) => ({ ...row, confidence: 0 })),
            answers,
            reply,
        };
    }

    const enough = requiredAnswered(questions, answers);

    if (resolved.confident && (enough || spent)) {
        return {
            kind: "ready",
            scenario: resolved.best,
            answers,
            mapping: conversationMapping(resolved.best),
            reply,
        };
    }

    if (spent) {
        return {
            kind: "stuck",
            best: resolved.best,
            alternatives: resolved.alternatives,
            answers,
            reply,
        };
    }

    return {
        kind: "asking",
        reply,
        leading: resolved.best,
        answers,
        outstanding: outstandingQuestions(questions, answers),
        turnsLeft: Math.max(0, maxTurns - guardianTurnCount),
    };
}

/* ------------------------------------------------------------------ the prompt */

/**
 * What the agent is, in one place. It is an intake nurse, not an author:
 * it listens, it asks the Scenario's own questions in its own words, and it
 * never describes, promises or begins the story. The arc belongs to the
 * Skeleton (ADR 0006) and the plan belongs to the Blueprint (E17.5) — an
 * agent that previewed the story here would be authoring it.
 */
export const CONVERSATION_SYSTEM = [
    "You are the intake voice of a children's picture-book product. A parent is telling you what their child is going through, so that a book can be made for that child.",
    "",
    "Your job each turn is to do three things at once:",
    "1. Rank which of the listed Scenarios this situation belongs to, best first, each with a confidence from 0 to 1. You may only choose from the Scenarios listed. You never invent one.",
    "2. Fill in any of the listed questions the parent has now actually told you the answer to. A question they have not answered stays null. Never guess, never infer beyond what they said.",
    "3. Write the next single thing to say to them.",
    "",
    "How to talk: warm, plain, and short — one or two sentences, one question at a time, the way a good health visitor talks. Use the child's name. Acknowledge what they just said before you ask anything. Never stack two questions into one turn.",
    "",
    "What you must never do: never describe, outline, promise or begin the story; never say what will happen in it or what it will teach; never mention Scenarios, questions, matching, confidence or any machinery. They are talking to a person, not filling in a form. The plan is shown to them on the next screen, not by you.",
    "",
    "When you have enough — the situation is clear and the required questions are answered — set enough to true and let your reply be a short, warm line that says you have what you need. Do not ask anything in that line.",
].join("\n");

/**
 * The turn's prompt: who the Child is, what may be chosen, what must be
 * learned, and the transcript so far.
 *
 * The Profile is included because the agent must talk about a named child of
 * a known age, and because a question whose answer is already on the Profile
 * is a question an adult should never be asked.
 */
export function conversationPrompt(input: {
    child: { name: string; ageBand: string; pronouns: string };
    catalogue: readonly (MappableScenario & { blurb: string })[];
    /** The leading Scenario's authored questions, or none on the first turn. */
    questions: readonly IntakeQuestion[];
    answers: IntakeAnswers;
    transcript: readonly ConversationTurn[];
}): string {
    const { child, catalogue, questions, answers, transcript } = input;
    const lines: string[] = [
        `The child: ${child.name}, ${child.pronouns}, age band ${child.ageBand}.`,
        "",
        "Scenarios you may choose from:",
        ...catalogue.map((row) => `- ${row.slug}: ${row.title} — ${row.blurb}`),
        "",
    ];

    if (questions.length > 0) {
        lines.push(
            "Questions the leading Scenario needs answered (ask these in your own words, never verbatim, one at a time):",
        );
        for (const question of questions) {
            const kind =
                question.type === "select"
                    ? `one of: ${(question.options ?? []).join(", ")}`
                    : question.type === "date"
                      ? "a date, YYYY-MM-DD"
                      : question.type === "boolean"
                        ? "yes or no"
                        : "a short text";
            const already = answers[question.key];
            const state =
                already === undefined
                    ? question.required
                        ? "NOT YET ANSWERED — required"
                        : "not yet answered — optional"
                    : `already answered: ${String(already)} — do not ask again`;
            lines.push(
                `- ${question.key} (${kind}): ${question.label} [${state}]`,
            );
        }
        lines.push("");
    } else {
        lines.push(
            "You do not know which Scenario this is yet, so there are no questions to ask from one. Ask what you most need to know to tell these situations apart.",
            "",
        );
    }

    lines.push("The conversation so far:");
    for (const turn of transcript) {
        lines.push(
            `${turn.role === "guardian" ? "Parent" : "You"}: ${turn.text}`,
        );
    }
    return lines.join("\n");
}
