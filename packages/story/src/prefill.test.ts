import { describe, expect, it } from "vitest";

import type { IntakeQuestion } from "./intake";
import { acceptPrefill, prefillSchemaFor } from "./prefill";

/**
 * E17.4 — a pre-filled answer is exactly as valid as a typed one, or it is
 * not an answer. The model proposes; these rules decide.
 */
const questions: IntakeQuestion[] = [
    { key: "babyName", label: "Baby's name?", type: "text", required: true },
    { key: "dueDate", label: "Due when?", type: "date", required: true },
    {
        key: "feeling",
        label: "Reacting how?",
        type: "select",
        required: true,
        options: ["excited", "worried"],
    },
    { key: "talked", label: "Talked yet?", type: "boolean", required: false },
];

describe("prefill", () => {
    it("keeps only answers that pass the question's own typed check", () => {
        expect(
            acceptPrefill(questions, {
                babyName: "Sam",
                dueDate: "next spring",
                feeling: "worried",
                talked: "yes",
                notAQuestion: "ignored",
            }),
        ).toEqual({ babyName: "Sam", feeling: "worried" });
    });

    it("treats null and absence as not an answer", () => {
        expect(
            acceptPrefill(questions, { babyName: null, talked: true }),
        ).toEqual({ talked: true });
    });

    it("constrains a select to its declared options at the schema level", () => {
        const schema = prefillSchemaFor(questions);
        expect(schema.safeParse({ feeling: "furious" }).success).toBe(false);
        expect(
            schema.safeParse({ feeling: "excited", talked: null }).success,
        ).toBe(true);
        expect(schema.safeParse({}).success).toBe(true);
    });
});
