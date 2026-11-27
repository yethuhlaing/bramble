import { describe, expect, it } from "vitest";

import {
    acceptHeard,
    conversationSchemaFor,
    conversationTranscriptSchema,
    decideConversation,
    guardianTurns,
    MAX_GUARDIAN_TURNS,
    outstandingQuestions,
    requiredAnswered,
    situationFrom,
    type ConversationTurn,
} from "./conversation";
import type { IntakeQuestion } from "./intake";
import { SITUATION_MAX_LENGTH } from "./mapping";

/**
 * E17.1 (revised) — the Composer is a conversation. This module decides what
 * happens after each Guardian turn, and ADR 0006 holds here or nowhere: the
 * Scenario still comes from the catalogue at a threshold, and every answer
 * the agent claims to have heard is re-validated against its authored
 * question before it counts.
 */

const catalogue = [
    { id: "s-sibling", slug: "new-sibling", title: "A new baby" },
    { id: "s-dark", slug: "the-dark", title: "The dark" },
    { id: "s-school", slug: "first-day", title: "The first day of school" },
];

const questions: IntakeQuestion[] = [
    {
        key: "babyName",
        label: "What is the baby called?",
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
        label: "How is she taking it?",
        type: "select",
        required: false,
        options: ["Excited", "Clingy", "Angry"],
    },
];

describe("the transcript", () => {
    const transcript: ConversationTurn[] = [
        { role: "guardian", text: "Mia is about to get a baby brother" },
        { role: "agent", text: "What a big change. What is he called?" },
        { role: "guardian", text: "Rowan, he is due in March" },
    ];

    it("counts only what the Guardian said", () => {
        expect(guardianTurns(transcript)).toHaveLength(2);
    });

    it("joins every Guardian line into the Situation a Story records", () => {
        expect(situationFrom(transcript)).toBe(
            "Mia is about to get a baby brother Rowan, he is due in March",
        );
    });

    it("clamps the Situation to the length a Situation is allowed", () => {
        const long: ConversationTurn[] = Array.from({ length: 5 }, () => ({
            role: "guardian" as const,
            text: "x".repeat(SITUATION_MAX_LENGTH),
        }));
        expect(situationFrom(long).length).toBe(SITUATION_MAX_LENGTH);
    });

    it("bounds how long a transcript may get", () => {
        const tooLong = Array.from(
            { length: MAX_GUARDIAN_TURNS * 2 + 1 },
            () => ({
                role: "guardian" as const,
                text: "hello",
            }),
        );
        expect(conversationTranscriptSchema.safeParse(tooLong).success).toBe(
            false,
        );
    });
});

describe("what the agent may say", () => {
    it("constrains the Scenario to the catalogue at the schema level", () => {
        const schema = conversationSchemaFor(
            ["new-sibling", "the-dark"],
            questions,
        );
        const invented = schema.safeParse({
            candidates: [{ slug: "a-scenario-we-never-wrote", confidence: 1 }],
            reply: "ok",
        });
        expect(invented.success).toBe(false);
    });

    it("constrains a select answer to the words the Scenario uses", () => {
        const schema = conversationSchemaFor(["new-sibling"], questions);
        const offMenu = schema.safeParse({
            candidates: [{ slug: "new-sibling", confidence: 0.9 }],
            answers: { reaction: "Inconsolable" },
            reply: "ok",
        });
        expect(offMenu.success).toBe(false);
    });

    it("refuses a reply long enough to start authoring the story", () => {
        const schema = conversationSchemaFor(["new-sibling"], questions);
        const essay = schema.safeParse({
            candidates: [{ slug: "new-sibling", confidence: 0.9 }],
            reply: "a".repeat(2000),
        });
        expect(essay.success).toBe(false);
    });
});

describe("accepting what the agent heard", () => {
    it("keeps only answers that would pass Intake validation", () => {
        expect(
            acceptHeard(questions, {
                babyName: "Rowan",
                dueDate: "not a date",
                reaction: "Thrilled",
            }),
        ).toEqual({ babyName: "Rowan" });
    });

    it("treats null, undefined and empty as simply unanswered", () => {
        expect(
            acceptHeard(questions, {
                babyName: null,
                dueDate: undefined,
                reaction: "",
            }),
        ).toEqual({});
    });

    it("ignores a key the Scenario never authored", () => {
        expect(acceptHeard(questions, { somethingElse: "x" })).toEqual({});
    });

    it("reports what is still outstanding, in authored order", () => {
        expect(
            outstandingQuestions(questions, { babyName: "Rowan" }).map(
                (q) => q.key,
            ),
        ).toEqual(["dueDate", "reaction"]);
    });

    it("needs only the required questions to be answered", () => {
        expect(requiredAnswered(questions, { babyName: "Rowan" })).toBe(false);
        expect(
            requiredAnswered(questions, {
                babyName: "Rowan",
                dueDate: "2026-03-01",
            }),
        ).toBe(true);
    });
});

describe("deciding what happens next", () => {
    /** The Scenario as the caller resolves it, before the decision runs. */
    const landed = (confidence: number) => ({
        confident: confidence >= 0.6,
        best: { ...catalogue[0]!, confidence },
        alternatives: [{ ...catalogue[1]!, confidence: confidence - 0.1 }],
    });

    const decide = (over: Partial<Parameters<typeof decideConversation>[0]>) =>
        decideConversation({
            resolved: landed(0.9),
            catalogue,
            questions,
            answers: {},
            reply: "What is the baby called?",
            guardianTurnCount: 1,
            ...over,
        });

    it("keeps asking while the Scenario is clear but answers are missing", () => {
        const decision = decide({});
        expect(decision.kind).toBe("asking");
        if (decision.kind !== "asking") return;
        expect(decision.leading?.slug).toBe("new-sibling");
        expect(decision.outstanding.map((q) => q.key)).toEqual([
            "babyName",
            "dueDate",
            "reaction",
        ]);
        expect(decision.turnsLeft).toBe(MAX_GUARDIAN_TURNS - 1);
    });

    it("is ready once the Scenario is confident and the required answers are in", () => {
        const decision = decide({
            answers: { babyName: "Rowan", dueDate: "2026-03-01" },
            reply: "I have what I need.",
        });
        expect(decision.kind).toBe("ready");
        if (decision.kind !== "ready") return;
        expect(decision.scenario.slug).toBe("new-sibling");
        expect(decision.mapping).toEqual({
            source: "composer",
            scenarioId: "s-sibling",
            slug: "new-sibling",
            confidence: 0.9,
            overridden: false,
            proposedSlug: "new-sibling",
        });
    });

    it("needs only the required answers, never the optional ones", () => {
        // `reaction` is optional: waiting for it would ask a question the
        // Scenario itself does not insist on.
        const decision = decide({
            answers: { babyName: "Rowan", dueDate: "2026-03-01" },
        });
        expect(decision.kind).toBe("ready");
    });

    it("does not end early on an unconfident Scenario", () => {
        const decision = decide({
            resolved: landed(0.3),
            answers: { babyName: "Rowan", dueDate: "2026-03-01" },
        });
        expect(decision.kind).toBe("asking");
    });

    it("hands over to the shelf when the budget runs out unconfident", () => {
        const decision = decide({
            resolved: landed(0.4),
            guardianTurnCount: MAX_GUARDIAN_TURNS,
        });
        expect(decision.kind).toBe("stuck");
        if (decision.kind !== "stuck") return;
        expect(decision.best.slug).toBe("new-sibling");
        expect(decision.alternatives.map((s) => s.slug)).toEqual(["the-dark"]);
    });

    it("goes to the Blueprint, not the shelf, when the budget runs out confident", () => {
        // The Scenario is known; sending them back to a shelf they never
        // wanted would be the worst possible end to five questions. The
        // Blueprint can still ask for what is missing.
        const decision = decide({ guardianTurnCount: MAX_GUARDIAN_TURNS });
        expect(decision.kind).toBe("ready");
    });

    it("falls back to the shelf when nothing the model named is in the catalogue", () => {
        const decision = decide({ resolved: null });
        expect(decision.kind).toBe("stuck");
        if (decision.kind !== "stuck") return;
        expect(decision.best.slug).toBe("new-sibling");
        expect(decision.best.confidence).toBe(0);
        expect(decision.alternatives.map((s) => s.slug)).toEqual([
            "the-dark",
            "first-day",
        ]);
    });

    it("keeps talking rather than inventing a Scenario when the shelf is empty", () => {
        const decision = decide({ resolved: null, catalogue: [] });
        expect(decision.kind).toBe("asking");
    });
});
