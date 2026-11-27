import { describe, expect, it } from "vitest";

import { buildBlueprint, castFromProfile } from "./blueprint";
import { EngineError, type EngineProfile } from "./engine";
import type { Skeleton } from "./skeleton";

/**
 * E17.5 — the Blueprint is rendered from the pinned Skeleton, never invented:
 * the arc is the fixed text of each Beat's chosen Variant with the model's
 * slots left out, and no model is called.
 */
const bands = (guidance: string, id = "v1") => ({
    "2-4": [{ id, guidance }],
    "5-7": [{ id, guidance }],
    "8-10": [{ id, guidance }],
});

const skeleton: Skeleton = {
    kind: "short",
    beats: [
        {
            id: "meets-the-noise",
            requiredVariables: ["childName"],
            variants: bands(
                "{{childName}} hears the hand dryer. {{slot:narration}}",
            ),
        },
        {
            id: "too-big",
            requiredVariables: ["childName", "feeling"],
            variants: bands(
                "{{childName}} feels {{feeling}}. Dad is near. {{slot:narration}}",
            ),
        },
        ...["tool", "tries", "owns", "ends"].map((id) => ({
            id,
            requiredVariables: ["childName"],
            variants: bands(`${id}: {{childName}}. {{slot:narration}}`),
        })),
    ],
};

const profile: EngineProfile = {
    name: "Maya",
    pronouns: "she/her",
    ageBand: "5-7",
    readingLevel: "early_reader",
    familyStructure: "single_parent",
    worldDetails: { pets: [{ name: "Pip", species: "dog" }] },
    lexicon: [
        { canonical: "Dad", family: "Baba" },
        { canonical: "scared", family: "wobbly" },
    ],
};

const scenario = {
    id: "s1",
    slug: "loud-noises",
    title: "Sudden loud noises",
    blurb: "For a child who finds sudden sounds too big.",
};

const questions = [
    {
        key: "feeling",
        label: "How does it feel?",
        type: "text" as const,
        required: true,
    },
];

describe("blueprint", () => {
    it("renders the arc from the pinned Skeleton with the model's part left out", () => {
        const blueprint = buildBlueprint({
            scenario,
            skeleton,
            profile,
            questions,
            intake: { feeling: "scared" },
            mapping: { source: "composer", confidence: 0.9, overridden: false },
        });
        expect(blueprint.arc).toHaveLength(6);
        expect(blueprint.arc[0]).toEqual({
            beatId: "meets-the-noise",
            label: "Meets the noise",
            line: "Maya hears the hand dryer.",
            source: "authored",
        });
        // Variables are in; slots are out; the family's words are used.
        expect(blueprint.arc[1]?.line).toBe("Maya feels wobbly. Baba is near.");
        expect(JSON.stringify(blueprint)).not.toMatch(/\{\{/);
    });

    it("carries the Scenario, how it was reached, the Cast, the Lexicon and the answers", () => {
        const blueprint = buildBlueprint({
            scenario,
            skeleton,
            profile,
            questions,
            intake: { feeling: "scared" },
            mapping: { source: "composer", confidence: 0.72, overridden: true },
        });
        expect(blueprint.scenario).toEqual({
            id: "s1",
            slug: "loud-noises",
            title: "Sudden loud noises",
            source: "composer",
            confidence: 0.72,
            overridden: true,
        });
        expect(blueprint.cast).toEqual(["Maya", "their parent", "Pip (dog)"]);
        expect(blueprint.doing).toBe(scenario.blurb);
        expect(blueprint.lexicon).toEqual(profile.lexicon);
        expect(blueprint.answers).toEqual([
            { key: "feeling", label: "How does it feel?", value: "scared" },
        ]);
    });

    it("is deterministic for the same pinned inputs", () => {
        const input = {
            scenario,
            skeleton,
            profile,
            questions,
            intake: { feeling: "scared" },
            mapping: {
                source: "catalogue" as const,
                confidence: null,
                overridden: false,
            },
        };
        expect(buildBlueprint(input)).toEqual(buildBlueprint(input));
    });

    it("fails where the plan would, before anything is generated", () => {
        expect(() =>
            buildBlueprint({
                scenario,
                skeleton,
                profile,
                questions,
                intake: {},
                mapping: {
                    source: "catalogue",
                    confidence: null,
                    overridden: false,
                },
            }),
        ).toThrow(EngineError);
    });

    it("never defaults the Cast to a mother and a father", () => {
        expect(
            castFromProfile({
                ...profile,
                familyStructure: "two_mums",
                worldDetails: {},
            }),
        ).toEqual(["Maya", "their two mums"]);
    });
});

/**
 * E17.5 revised — the Blueprint is written, not looked up. The agent's lines
 * replace the authored ones where they survive; the Skeleton's beats and
 * their order never move.
 */
describe("a composed blueprint", () => {
    const base = {
        scenario,
        skeleton,
        profile,
        questions,
        intake: { feeling: "scared" },
        mapping: {
            source: "composer" as const,
            confidence: 0.9,
            overridden: false,
        },
    };

    it("shows the agent's line in place of the authored one", () => {
        const blueprint = buildBlueprint({
            ...base,
            composed: [
                {
                    beatId: "meets-the-noise",
                    line: "Maya is washing her hands when the dryer roars.",
                },
            ],
        });
        expect(blueprint.composed).toBe(true);
        expect(blueprint.arc[0]).toEqual({
            beatId: "meets-the-noise",
            label: "Meets the noise",
            line: "Maya is washing her hands when the dryer roars.",
            source: "composed",
        });
        expect(blueprint.arc[1]?.source).toBe("authored");
    });

    it("keeps the Skeleton's beats and order whatever the agent returns", () => {
        const plain = buildBlueprint(base);
        const blueprint = buildBlueprint({
            ...base,
            composed: [
                { beatId: "ends", line: "Last." },
                { beatId: "meets-the-noise", line: "First." },
            ],
        });
        expect(blueprint.arc.map((step) => step.beatId)).toEqual(
            plain.arc.map((step) => step.beatId),
        );
    });

    it("replaces a line naming a Sensitivity with the authored one", () => {
        const plain = buildBlueprint(base);
        const blueprint = buildBlueprint({
            ...base,
            composed: [
                { beatId: "meets-the-noise", line: "Maya goes to hospital." },
            ],
            sensitivities: {
                topicsToAvoid: ["hospital"],
                wordsToAvoid: [],
                knownTriggers: [],
            },
        });
        expect(blueprint.arc[0]).toEqual(plain.arc[0]);
        expect(blueprint.composed).toBe(false);
        expect(blueprint.rejected).toContainEqual({
            beatId: "meets-the-noise",
            reason: "sensitive",
            terms: ["hospital"],
        });
    });

    it("is the authored Blueprint when nothing was composed", () => {
        expect(buildBlueprint({ ...base, composed: [] })).toEqual(
            buildBlueprint(base),
        );
    });
});
