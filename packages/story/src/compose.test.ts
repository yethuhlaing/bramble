import { describe, expect, it } from "vitest";

import {
    acceptComposed,
    arcSteers,
    COMPOSE_LINE_MAX_LENGTH,
    composePrompt,
    steersFrom,
} from "./compose";
import type { StoryBrief } from "./brief";
import type { Sensitivities } from "./safety";

/**
 * The plain arc a composed Story falls back to, position by position. These
 * stand in for `fallbackArc`'s lines in these tests: what matters is that a
 * refused line is replaced by *something* readable, not which line.
 */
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

describe("arcSteers", () => {
    it("steers every page, fallbacks included", () => {
        // A composed page has no authored template, so a page left without a
        // steer would be generated from nothing at all.
        const { arc } = acceptComposed({
            authored,
            proposed: [{ beatId: "the-change", line: "A cot appears." }],
        });
        expect(arcSteers(arc)).toEqual({
            "ordinary-world": "Maya's day begins as it always does.",
            "the-change": "A cot appears.",
            "the-feeling": "Maya does not like how that feels.",
        });
    });
});

describe("composePrompt", () => {
    const brief: StoryBrief = {
        summary: "Maya is meeting her new baby brother Theo.",
        notes: [{ label: "What she does", value: "Keeps hitting the cot" }],
    };

    const base = {
        child: {
            name: "Maya",
            ageBand: "5-7",
            pronouns: "she/her",
            cast: ["Maya", "their two mums"],
        },
        brief,
        beatCount: 6,
    };

    it("gives the agent the Brief, not a Scenario", () => {
        const prompt = composePrompt(base);
        expect(prompt).toContain("Maya is meeting her new baby brother Theo.");
        expect(prompt).toContain("Keeps hitting the cot");
        expect(prompt).toContain("Maya, she/her, age band 5-7");
        expect(prompt).toContain("their two mums");
    });

    it("fixes the page count, so a Short Story is never a long one cut off", () => {
        expect(composePrompt(base)).toContain("exactly 6 pages");
        expect(composePrompt({ ...base, beatCount: 12 })).toContain(
            "exactly 12 pages",
        );
    });

    it("carries the Guardian's own words, not a summary of them", () => {
        const prompt = composePrompt({
            ...base,
            transcript: [
                { role: "guardian", text: "She keeps hitting the cot." },
            ],
        });
        expect(prompt).toContain("She keeps hitting the cot.");
    });

    it("gives a revision the plan it is correcting", () => {
        const prompt = composePrompt({
            ...base,
            revision: {
                instruction: "Make it gentler.",
                current: [
                    {
                        id: "the-change",
                        label: "The change",
                        line: "A cot appears.",
                    },
                ],
            },
        });
        expect(prompt).toContain("Make it gentler.");
        expect(prompt).toContain("A cot appears.");
        expect(prompt).toContain("ids included");
    });
});
