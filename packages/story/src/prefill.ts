import { z } from "zod";

import {
    intakeAnswerProblem,
    type IntakeAnswers,
    type IntakeQuestion,
} from "./intake";

/**
 * Intake pre-fill (E17.4): a Guardian is never asked for something they just
 * typed. The model reads the Situation against the Scenario's authored
 * questions and offers an answer for each one the text already settles; the
 * rest stay unanswered and are asked as usual.
 *
 * The model proposes; this module decides. Every proposed answer must pass
 * the same typed check `validateIntakeAnswers` applies — a select must be one
 * of the declared options, a date must be a date — or it is dropped, so a
 * pre-filled Intake is exactly as valid as a typed one.
 */

/**
 * The extraction contract for one Scenario's questions: every key optional
 * and nullable, because "the Situation does not say" is the common answer.
 * A select is constrained to its options at the schema level, so the model
 * cannot answer in words the Scenario does not use.
 */
export function prefillSchemaFor(questions: readonly IntakeQuestion[]) {
    return z.object(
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
}

/**
 * Keeps only the proposed answers that would pass Intake validation for
 * their question. Null, undefined and anything mistyped is simply not an
 * answer. Pure, so the rule is the same whichever model proposed.
 */
export function acceptPrefill(
    questions: readonly IntakeQuestion[],
    proposed: Record<string, unknown>,
): IntakeAnswers {
    const accepted: IntakeAnswers = {};
    for (const question of questions) {
        const value = proposed[question.key];
        if (value === undefined || value === null) continue;
        if (intakeAnswerProblem(question, value) === undefined) {
            accepted[question.key] = value as string | boolean;
        }
    }
    return accepted;
}
