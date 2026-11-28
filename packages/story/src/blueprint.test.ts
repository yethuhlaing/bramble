import { describe, expect, it } from "vitest";

import { ARC_BEAT_COUNTS, fallbackArc, type ComposedArc } from "./arc";
import {
    arcFromBlueprint,
    buildBlueprint,
    castFromProfile,
    plainBlueprint,
} from "./blueprint";
import type { StoryBrief } from "./brief";
import type { EngineProfile } from "./engine";

/**
 * E17.5 under ADR 0009 — the Blueprint is composed, not looked up. What is
 * tested here is the part that is still deterministic: given an Arc and a
 * Brief, the same Blueprint comes out, the family's words are applied, and
 * any line that fails its safety checks degrades to the plain arc's line for
 * that position rather than to an error.
 */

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

const brief: StoryBrief = {
    summary: "Maya is starting swimming lessons and dreads the deep end.",
    notes: [
        { label: "When", value: "Saturday mornings" },
        { label: "What she does", value: "Hides her swim bag behind the sofa" },
    ],
};

const line = (n: number) => `Page ${n}: something happens to Maya.`;

const arcOf = (overrides: Record<number, string> = {}): ComposedArc => ({
    title: "The Deep End",
    beats: Array.from({ length: ARC_BEAT_COUNTS.short }, (_, index) => ({
        id: `beat-${index + 1}`,
        label: `Beat ${index + 1}`,
        line: overrides[index] ?? line(index + 1),
    })),
});

describe("buildBlueprint", () => {
    it("is the composed arc, in order, with the Brief and a title", () => {
        const blueprint = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: arcOf(),
        });

        expect(blueprint.title).toBe("The Deep End");
        expect(blueprint.summary).toBe(brief.summary);
        expect(blueprint.notes).toEqual(brief.notes);
        expect(blueprint.template).toBeNull();
        expect(blueprint.arc).toHaveLength(ARC_BEAT_COUNTS.short);
        expect(blueprint.arc.map((step) => step.beatId)).toEqual([
            "beat-1",
            "beat-2",
            "beat-3",
            "beat-4",
            "beat-5",
            "beat-6",
        ]);
        expect(blueprint.arc.every((step) => step.source === "composed")).toBe(
            true,
        );
        expect(blueprint.composed).toBe(true);
        expect(blueprint.rejected).toEqual([]);
    });

    it("is deterministic: the same inputs give the same Blueprint", () => {
        const once = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: arcOf(),
        });
        const twice = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: arcOf(),
        });
        expect(once).toEqual(twice);
    });

    it("writes the family's own words into every line", () => {
        const blueprint = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: arcOf({ 0: "Maya is scared, and Dad sits down beside her." }),
        });
        expect(blueprint.arc[0]?.line).toBe(
            "Maya is wobbly, and Baba sits down beside her.",
        );
    });

    it("replaces a line that names a Sensitivity with the plain one", () => {
        const blueprint = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: arcOf({ 2: "Maya thinks about the hospital again." }),
            sensitivities: {
                topicsToAvoid: ["hospital"],
                wordsToAvoid: [],
                knownTriggers: [],
            },
        });

        const plain = fallbackArc("short");
        expect(blueprint.arc[2]?.source).toBe("authored");
        expect(blueprint.arc[2]?.line).toBe(plain[2]?.line);
        expect(blueprint.rejected).toEqual([
            { beatId: "beat-3", reason: "sensitive", terms: ["hospital"] },
        ]);
        // The rest of the arc is untouched: rejection is per line.
        expect(blueprint.arc[1]?.source).toBe("composed");
        expect(blueprint.composed).toBe(true);
    });

    it("keeps the Template it started from, as provenance", () => {
        const blueprint = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: arcOf(),
            template: {
                id: "s1",
                slug: "new-sibling",
                title: "A new baby is coming",
            },
        });
        expect(blueprint.template).toEqual({
            id: "s1",
            slug: "new-sibling",
            title: "A new baby is coming",
        });
    });
});

describe("plainBlueprint", () => {
    it("is a complete, readable Blueprint when nothing could be composed", () => {
        const blueprint = plainBlueprint({ kind: "short", brief, profile });

        expect(blueprint.arc).toHaveLength(ARC_BEAT_COUNTS.short);
        expect(blueprint.arc.every((step) => step.line.length > 0)).toBe(true);
        expect(blueprint.title).toBe("A story for Maya");
        expect(blueprint.summary).toBe(brief.summary);
        // Nothing was attempted, so nothing is recorded as refused.
        expect(blueprint.rejected).toEqual([]);
    });

    it("gives a Full Story twice the pages of a Short one", () => {
        expect(
            plainBlueprint({ kind: "full", brief, profile }).arc,
        ).toHaveLength(ARC_BEAT_COUNTS.full);
    });
});

describe("arcFromBlueprint", () => {
    it("round-trips what a browser hands back", () => {
        const blueprint = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: arcOf(),
        });
        const arc = arcFromBlueprint(blueprint);

        expect(arc.title).toBe("The Deep End");
        expect(arc.beats).toHaveLength(ARC_BEAT_COUNTS.short);
        expect(
            buildBlueprint({ kind: "short", brief, profile, arc }).arc,
        ).toEqual(blueprint.arc);
    });
});

describe("castFromProfile", () => {
    it("names the Child first, then their people and pets", () => {
        expect(castFromProfile(profile)).toEqual([
            "Maya",
            "their parent",
            "Pip (dog)",
        ]);
    });

    it("never defaults a family to a mum and a dad", () => {
        expect(
            castFromProfile({ ...profile, familyStructure: "two_dads" }),
        ).toContain("their two dads");
        expect(
            castFromProfile({ ...profile, familyStructure: "kinship_care" }),
        ).toContain("kinship care");
    });
});
