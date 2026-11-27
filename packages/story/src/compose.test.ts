import { describe, expect, it } from "vitest";

import {
    acceptComposed,
    COMPOSE_LINE_MAX_LENGTH,
    composePrompt,
    compositionSchemaFor,
    steersFrom,
} from "./compose";
import type { Sensitivities } from "./safety";

const authored = [
    { beatId: "ordinary-world", line: "Maya's day begins as it always does." },
    { beatId: "the-change", line: "Something is different today." },
    { beatId: "the-feeling", line: "Maya does not like how that feels." },
];

const none: Sensitivities = {
    topicsToAvoid: [],
    wordsToAvoid: [],
    knownTriggers: [],
};

describe("compositionSchemaFor", () => {
    it("constrains beat ids to the pinned Skeleton", () => {
        const schema = compositionSchemaFor(["a", "b"]);
        expect(
            schema.safeParse({
                beats: [
                    { beatId: "a", line: "one" },
                    { beatId: "invented", line: "two" },
                ],
            }).success,
        ).toBe(false);
    });

    it("requires exactly one line per Beat", () => {
        const schema = compositionSchemaFor(["a", "b"]);
        expect(
            schema.safeParse({ beats: [{ beatId: "a", line: "x" }] }).success,
        ).toBe(false);
        expect(
            schema.safeParse({
                beats: [
                    { beatId: "a", line: "x" },
                    { beatId: "b", line: "y" },
                ],
            }).success,
        ).toBe(true);
    });
});

describe("acceptComposed", () => {
    it("keeps the Skeleton's order whatever order the agent answered in", () => {
        const { arc } = acceptComposed({
            authored,
            proposed: [
                { beatId: "the-feeling", line: "Maya's chest goes tight." },
                { beatId: "the-change", line: "A cot appears in her room." },
                { beatId: "ordinary-world", line: "Maya feeds the cat." },
            ],
        });
        expect(arc.map((step) => step.beatId)).toEqual([
            "ordinary-world",
            "the-change",
            "the-feeling",
        ]);
        expect(arc.every((step) => step.source === "composed")).toBe(true);
    });

    it("falls back per Beat, not for the whole arc", () => {
        const { arc, rejected, composed } = acceptComposed({
            authored,
            proposed: [{ beatId: "the-change", line: "A cot appears." }],
        });
        expect(composed).toBe(true);
        expect(arc[0]).toEqual({ ...authored[0], source: "authored" });
        expect(arc[1]).toEqual({
            beatId: "the-change",
            line: "A cot appears.",
            source: "composed",
        });
        expect(rejected.map((entry) => entry.reason)).toEqual([
            "missing",
            "missing",
        ]);
    });

    it("is the authored arc when nothing was composed", () => {
        for (const proposed of [undefined, []]) {
            const { arc, composed, rejected } = acceptComposed({
                authored,
                proposed,
            });
            expect(composed).toBe(false);
            // Not composing is not a rejection: a template Blueprint is a
            // complete Blueprint, and nothing about it needs reviewing.
            expect(rejected).toEqual([]);
            expect(arc).toEqual(
                authored.map((step) => ({ ...step, source: "authored" })),
            );
        }
    });

    it("refuses a line naming a Sensitivity, and keeps the rest", () => {
        const { arc, rejected } = acceptComposed({
            authored,
            proposed: [
                { beatId: "ordinary-world", line: "Maya feeds the cat." },
                { beatId: "the-change", line: "Maya visits the hospital." },
                { beatId: "the-feeling", line: "Maya's chest goes tight." },
            ],
            sensitivities: { ...none, topicsToAvoid: ["hospital"] },
        });
        expect(arc[1]?.source).toBe("authored");
        expect(arc[0]?.source).toBe("composed");
        expect(arc[2]?.source).toBe("composed");
        expect(rejected).toEqual([
            { beatId: "the-change", reason: "sensitive", terms: ["hospital"] },
        ]);
    });

    it("refuses a line that trips Crisis Routing", () => {
        const { arc, rejected } = acceptComposed({
            authored,
            proposed: [
                { beatId: "the-feeling", line: "Maya says she wants to die." },
            ],
        });
        expect(arc[2]?.source).toBe("authored");
        expect(
            rejected.find((entry) => entry.beatId === "the-feeling")?.reason,
        ).toBe("crisis");
    });

    it("refuses template syntax, which would otherwise be rendered", () => {
        const { arc, rejected } = acceptComposed({
            authored,
            proposed: [
                {
                    beatId: "ordinary-world",
                    line: "{{childName}} feeds the cat.",
                },
            ],
        });
        expect(arc[0]?.source).toBe("authored");
        expect(rejected[0]).toMatchObject({ reason: "template" });
    });

    it("refuses prose: a line long enough to be the page itself", () => {
        const { arc, rejected } = acceptComposed({
            authored,
            proposed: [
                {
                    beatId: "ordinary-world",
                    line: "a".repeat(COMPOSE_LINE_MAX_LENGTH + 1),
                },
            ],
        });
        expect(arc[0]?.source).toBe("authored");
        expect(rejected[0]).toMatchObject({ reason: "too-long" });
    });

    it("ignores a Beat the agent answered twice", () => {
        const { arc } = acceptComposed({
            authored,
            proposed: [
                { beatId: "ordinary-world", line: "The first line." },
                { beatId: "ordinary-world", line: "The second line." },
            ],
        });
        expect(arc[0]?.line).toBe("The first line.");
    });

    it("cannot be made to add or drop a Beat", () => {
        const { arc } = acceptComposed({
            authored,
            proposed: [
                { beatId: "ordinary-world", line: "One." },
                { beatId: "a-beat-that-does-not-exist", line: "Two." },
            ],
        });
        expect(arc).toHaveLength(authored.length);
    });
});

describe("steersFrom", () => {
    it("steers only the pages the agent actually wrote", () => {
        const { arc } = acceptComposed({
            authored,
            proposed: [{ beatId: "the-change", line: "A cot appears." }],
        });
        expect(steersFrom(arc)).toEqual({ "the-change": "A cot appears." });
    });
});

describe("composePrompt", () => {
    const base = {
        child: {
            name: "Maya",
            ageBand: "5-7",
            pronouns: "she/her",
            cast: ["Maya", "their two mums"],
        },
        scenario: {
            id: "s1",
            slug: "new-sibling",
            title: "A new baby",
            blurb: "For a child meeting a new sibling.",
        },
        arc: authored.map((step) => ({
            beatId: step.beatId,
            label: step.beatId,
            authored: step.line,
        })),
        questions: [
            {
                key: "babyName",
                label: "What is the baby called?",
                type: "text" as const,
                required: true,
            },
        ],
        answers: { babyName: "Theo" },
    };

    it("names every Beat the agent must answer for", () => {
        const prompt = composePrompt(base);
        for (const step of authored) {
            expect(prompt).toContain(step.beatId);
        }
    });

    it("carries the Guardian's own words, not a summary", () => {
        const prompt = composePrompt({
            ...base,
            transcript: [
                { role: "guardian", text: "She keeps hitting the cot." },
            ],
        });
        expect(prompt).toContain("She keeps hitting the cot.");
    });

    it("tells a template Blueprint to stay close to the authored line", () => {
        const prompt = composePrompt(base);
        expect(prompt).toContain("Stay close to the authored line");
    });

    it("gives a revision the plan it is correcting", () => {
        const prompt = composePrompt({
            ...base,
            revision: {
                instruction: "Make it gentler.",
                current: [{ beatId: "the-change", line: "A cot appears." }],
            },
        });
        expect(prompt).toContain("Make it gentler.");
        expect(prompt).toContain("A cot appears.");
    });
});
