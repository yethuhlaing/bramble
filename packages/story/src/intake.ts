import { z } from "zod";

/**
 * Intake: the questions that make a Story about *this week*, not a generic
 * book with a name substituted in.
 *
 * Questions are authored as part of a Scenario; answers are given per Story
 * (S4 stores them) and feed the engine as declared variables keyed by
 * question key. A Guardian must complete Intake in under 90 seconds, so a
 * Scenario declares three to six targeted questions, each a quick typed
 * input: a short text, a date, a pick from declared options, or yes/no.
 *
 * This module is pure: `validateIntakeAnswers` is the single gate an answer
 * set must pass before a Story may start.
 */

export const INTAKE_QUESTION_TYPES = [
    "text",
    "date",
    "select",
    "boolean",
] as const;
export const intakeQuestionTypeSchema = z.enum(INTAKE_QUESTION_TYPES);
export type IntakeQuestionType = z.infer<typeof intakeQuestionTypeSchema>;

/** One targeted question. `key` is the engine variable name it fills. */
export const intakeQuestionSchema = z
    .object({
        key: z
            .string()
            .min(1)
            .max(64)
            .regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
        /** The Guardian-facing wording (rendered by W5). */
        label: z.string().min(1).max(200),
        type: intakeQuestionTypeSchema,
        required: z.boolean().default(true),
        /** Declared choices; present exactly when type is "select". */
        options: z.array(z.string().min(1).max(120)).min(2).max(8).optional(),
    })
    .check((ctx) => {
        const { type, options } = ctx.value;
        if (type === "select" && !options) {
            ctx.issues.push({
                code: "custom",
                message: "A select question must declare its options",
                input: ctx.value,
                path: ["options"],
            });
        }
        if (type !== "select" && options) {
            ctx.issues.push({
                code: "custom",
                message: "Only a select question declares options",
                input: ctx.value,
                path: ["options"],
            });
        }
    });
export type IntakeQuestion = z.infer<typeof intakeQuestionSchema>;

/** 3–6 questions: enough to anchor the Story, few enough for 90 seconds. */
export const intakeQuestionsSchema = z
    .array(intakeQuestionSchema)
    .min(3)
    .max(6)
    .check((ctx) => {
        const keys = new Set(ctx.value.map((q) => q.key));
        if (keys.size !== ctx.value.length) {
            ctx.issues.push({
                code: "custom",
                message:
                    "Question keys must be unique: each fills one engine variable",
                input: ctx.value,
            });
        }
    });

/** Dates answer as ISO "YYYY-MM-DD"; no time, no timezone. */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type IntakeAnswerValue = string | boolean;
/** A validated answer set: engine variables keyed by question key. */
export type IntakeAnswers = Record<string, IntakeAnswerValue>;

export type IntakeAnswerError = { key: string; message: string };
export type IntakeValidationResult =
    | { ok: true; answers: IntakeAnswers }
    | { ok: false; errors: IntakeAnswerError[] };

/**
 * Why one value is not an answer to one question, or undefined when it is.
 * The single typed rule, shared by validation and by pre-fill (E17.4): an
 * answer the model proposed from a Situation must pass exactly this.
 */
export function intakeAnswerProblem(
    question: IntakeQuestion,
    value: unknown,
): string | undefined {
    switch (question.type) {
        case "text":
            if (typeof value !== "string" || value.trim().length === 0) {
                return "Answer with a short text";
            }
            if (value.length > 200) {
                return "Keep the answer under 200 characters";
            }
            return undefined;
        case "date":
            if (
                typeof value !== "string" ||
                !ISO_DATE.test(value) ||
                Number.isNaN(Date.parse(value))
            ) {
                return "Answer with a date (YYYY-MM-DD)";
            }
            return undefined;
        case "select":
            if (
                typeof value !== "string" ||
                !question.options?.includes(value)
            ) {
                return "Pick one of the declared options";
            }
            return undefined;
        case "boolean":
            if (typeof value !== "boolean") {
                return "Answer yes or no";
            }
            return undefined;
    }
}

/**
 * Validates an answer set against a Scenario's declared questions. An answer
 * set that does not satisfy the Scenario cannot start a Story: S4 calls this
 * before creating one, and again when a Guardian changes an answer before
 * generation. On success the returned `answers` are the engine variables.
 */
export function validateIntakeAnswers(
    questions: IntakeQuestion[],
    answers: Record<string, unknown>,
): IntakeValidationResult {
    const errors: IntakeAnswerError[] = [];
    const declared = new Map(questions.map((q) => [q.key, q]));
    for (const key of Object.keys(answers)) {
        if (!declared.has(key)) {
            errors.push({
                key,
                message: "Not a question this Scenario asks",
            });
        }
    }
    const valid: IntakeAnswers = {};
    for (const question of questions) {
        const value = answers[question.key];
        if (value === undefined || value === null) {
            if (question.required) {
                errors.push({
                    key: question.key,
                    message: "This question needs an answer",
                });
            }
            continue;
        }
        const message = intakeAnswerProblem(question, value);
        if (message) {
            errors.push({ key: question.key, message });
        } else {
            valid[question.key] = value as IntakeAnswerValue;
        }
    }
    if (errors.length > 0) {
        return { ok: false, errors };
    }
    return { ok: true, answers: valid };
}
