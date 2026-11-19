import { describe, expect, test } from "vitest";

import {
    intakeQuestionsSchema,
    validateIntakeAnswers,
    type IntakeQuestion,
} from "./intake";

const questions: IntakeQuestion[] = [
    {
        key: "babyName",
        label: "What is the baby's name?",
        type: "text",
        required: true,
    },
    {
        key: "dueDate",
        label: "When is the baby due?",
        type: "date",
        required: true,
    },
    {
        key: "reaction",
        label: "How is your child reacting so far?",
        type: "select",
        required: true,
        options: ["excited", "worried", "hasn't noticed"],
    },
    {
        key: "hasMetBaby",
        label: "Has your child met a new baby before?",
        type: "boolean",
        required: false,
    },
];

describe("intake question authoring", () => {
    // AC: Intake completes in under 90 seconds — the format enforces the
    // budget: 3–6 targeted questions, each a quick typed input.
    test("a Scenario declares three to six typed questions with unique keys", () => {
        expect(intakeQuestionsSchema.safeParse(questions).success).toBe(true);
        // Two questions are too few to make the Story about this week.
        expect(
            intakeQuestionsSchema.safeParse(questions.slice(0, 2)).success,
        ).toBe(false);
        // Seven questions blow the 90-second budget.
        const seven = Array.from({ length: 7 }, (_, i) => ({
            ...questions[0]!,
            key: `q${i}`,
        }));
        expect(intakeQuestionsSchema.safeParse(seven).success).toBe(false);
        // Duplicate keys would collide as engine variables.
        const dupes = [questions[0]!, questions[0]!, questions[1]!];
        expect(intakeQuestionsSchema.safeParse(dupes).success).toBe(false);
        // A select question must declare its options.
        const bareSelect = [
            questions[0]!,
            questions[1]!,
            { ...questions[2]!, options: undefined },
        ];
        expect(intakeQuestionsSchema.safeParse(bareSelect).success).toBe(false);
    });
});

describe("validateIntakeAnswers", () => {
    // AC: answers are typed and validated against the Scenario's declared
    // questions; an answer set that does not satisfy them cannot start a
    // Story (S4 calls this before creating one).
    test("rejects an answer set that does not satisfy the Scenario", () => {
        const result = validateIntakeAnswers(questions, {
            babyName: "", // required text must be non-empty
            dueDate: "soon", // not a date
            reaction: "angry", // not one of the declared options
            favouriteColor: "blue", // not a declared question
            // hasMetBaby omitted: fine, it is optional
        });
        expect(result.ok).toBe(false);
        if (!result.ok) {
            const keys = result.errors.map((e) => e.key).sort();
            expect(keys).toEqual([
                "babyName",
                "dueDate",
                "favouriteColor",
                "reaction",
            ]);
        }
        // A missing required answer also fails.
        const missing = validateIntakeAnswers(questions, {
            babyName: "Nora",
            reaction: "excited",
        });
        expect(missing.ok).toBe(false);
        if (!missing.ok) {
            expect(missing.errors.map((e) => e.key)).toEqual(["dueDate"]);
        }
    });

    // AC: answers are available to the engine as declared variables — a
    // valid set normalizes to a record keyed by question key.
    test("a valid answer set normalizes to engine variables", () => {
        const result = validateIntakeAnswers(questions, {
            babyName: "Nora",
            dueDate: "2026-12-05",
            reaction: "worried",
            hasMetBaby: true,
        });
        expect(result).toEqual({
            ok: true,
            answers: {
                babyName: "Nora",
                dueDate: "2026-12-05",
                reaction: "worried",
                hasMetBaby: true,
            },
        });
    });
});
