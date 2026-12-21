import { describe, expect, it } from "vitest";

import { fallbackArc } from "./arc";
import { buildBlueprint } from "./blueprint";
import type { EngineProfile } from "./engine";
import { SHAPE_IDS, SHAPES, type ShapeId } from "./shape";
import { SKELETON_KINDS, type SkeletonKind } from "./skeleton";
import {
    acceptStoryline,
    composerOutputSchemaFor,
    PREMISE_MAX_LENGTH,
    storylineLockViolation,
    TAKEAWAY_MAX_LENGTH,
} from "./storyline";

/**
 * The Storyline (SM3), as pure rules: what the composer's contract accepts,
 * what survives its checks, and what the heavy-topic lock forbids.
 */

const sensitivities = {
    topicsToAvoid: [],
    wordsToAvoid: ["thunder"],
    knownTriggers: [],
};

function compositionFor(shape: ShapeId, kind: SkeletonKind) {
    return {
        shape,
        title: "Maths Day",
        premise: "Ayla wants to get her sums right on maths day.",
        takeaway: SHAPES[shape].carriesTakeaway ? "I can try again." : "",
        beats: fallbackArc(kind, shape),
    };
}

describe("composerOutputSchemaFor", () => {
    it("accepts a valid composition for each Shape and kind", () => {
        for (const kind of SKELETON_KINDS) {
            for (const shape of SHAPE_IDS) {
                const parsed = composerOutputSchemaFor(kind).safeParse(
                    compositionFor(shape, kind),
                );
                expect(parsed.success, `${shape}/${kind}`).toBe(true);
            }
        }
    });

    it("rejects a Takeaway on Hard feeling", () => {
        const parsed = composerOutputSchemaFor("short").safeParse({
            ...compositionFor("hard_feeling", "short"),
            takeaway: "Be brave.",
        });
        expect(parsed.success).toBe(false);
    });

    it("rejects a missing Takeaway on a Shape that carries one", () => {
        const parsed = composerOutputSchemaFor("short").safeParse({
            ...compositionFor("challenge", "short"),
            takeaway: "",
        });
        expect(parsed.success).toBe(false);
    });

    it("rejects the wrong Beat count for the kind", () => {
        const parsed = composerOutputSchemaFor("full").safeParse(
            compositionFor("challenge", "short"),
        );
        expect(parsed.success).toBe(false);
    });

    it("rejects an unknown Shape", () => {
        const parsed = composerOutputSchemaFor("short").safeParse({
            ...compositionFor("challenge", "short"),
            shape: "tragedy",
        });
        expect(parsed.success).toBe(false);
    });
});

describe("acceptStoryline", () => {
    const accept = (
        proposed: Parameters<typeof acceptStoryline>[0]["proposed"],
        locked = false,
    ) =>
        acceptStoryline({
            proposed,
            locked,
            sensitivities,
            childName: "Ayla",
        });

    it("keeps a clean composition as it was proposed", () => {
        const { storyline, rejected } = accept({
            shape: "challenge",
            premise: "Ayla wants to swim a width.",
            takeaway: "I can do it slowly.",
        });
        expect(storyline).toEqual({
            shape: "challenge",
            premise: "Ayla wants to swim a width.",
            takeaway: "I can do it slowly.",
            locked: false,
        });
        expect(rejected).toEqual([]);
    });

    it("holds a locked Story to Hard feeling with no Takeaway, whatever was proposed", () => {
        const { storyline } = accept(
            {
                shape: "challenge",
                premise: "Ayla says goodbye to Grandad.",
                takeaway: "Try harder.",
            },
            true,
        );
        expect(storyline.shape).toBe("hard_feeling");
        expect(storyline.takeaway).toBeNull();
        expect(storyline.locked).toBe(true);
        expect(storyline.premise).toBe("Ayla says goodbye to Grandad.");
    });

    it("replaces a Takeaway naming a Sensitivity with the Shape's plain one, and records why", () => {
        const { storyline, rejected } = accept({
            shape: "adventure",
            premise: "Ayla walks to the park.",
            takeaway: "Thunder cannot stop me.",
        });
        expect(storyline.takeaway).toBe(SHAPES.adventure.fallbackTakeaway);
        expect(rejected).toEqual([
            { beatId: "takeaway", reason: "sensitive", terms: ["thunder"] },
        ]);
    });

    it("replaces a premise naming a Sensitivity with the Shape's plain one", () => {
        const { storyline, rejected } = accept({
            shape: "curiosity",
            premise: "Ayla wonders where thunder comes from.",
            takeaway: "I can find out.",
        });
        expect(storyline.premise).not.toMatch(/thunder/i);
        expect(storyline.premise).toContain("Ayla");
        expect(rejected[0]).toMatchObject({
            beatId: "premise",
            reason: "sensitive",
        });
    });

    it("replaces an over-long line rather than cutting it", () => {
        const { storyline } = accept({
            shape: "kindness",
            premise: "x".repeat(PREMISE_MAX_LENGTH + 1),
            takeaway: "y".repeat(TAKEAWAY_MAX_LENGTH + 1),
        });
        expect(storyline.premise).toContain("Ayla");
        expect(storyline.takeaway).toBe(SHAPES.kindness.fallbackTakeaway);
    });

    it("treats an unknown Shape as Hard feeling", () => {
        expect(accept({ shape: "tragedy" }).storyline.shape).toBe(
            "hard_feeling",
        );
        expect(accept(undefined).storyline.shape).toBe("hard_feeling");
    });
});

describe("storylineLockViolation", () => {
    it("refuses another Shape or a Takeaway on a locked Story", () => {
        expect(storylineLockViolation({ shape: "challenge" }, true)).toBe(
            "shape",
        );
        expect(
            storylineLockViolation(
                { shape: "hard_feeling", takeaway: "Be brave." },
                true,
            ),
        ).toBe("takeaway");
    });

    it("allows Hard feeling with no Takeaway on a locked Story, and anything on an unlocked one", () => {
        expect(
            storylineLockViolation(
                { shape: "hard_feeling", takeaway: null },
                true,
            ),
        ).toBeNull();
        expect(
            storylineLockViolation(
                { shape: "challenge", takeaway: "I can." },
                false,
            ),
        ).toBeNull();
    });
});

describe("the Blueprint's Storyline", () => {
    const profile: EngineProfile = {
        name: "Ayla",
        pronouns: "she/her",
        ageBand: "5-7",
        readingLevel: "early_reader",
        familyStructure: "single_parent",
        worldDetails: {},
    };
    const brief = { summary: "Ayla has a maths day.", notes: [] };

    it("falls back to the plain arc of its own Shape", () => {
        const blueprint = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: { title: "Maths Day", beats: [] },
            storyline: { shape: "challenge" },
            locked: false,
        });
        expect(blueprint.storyline.shape).toBe("challenge");
        expect(blueprint.arc.map((step) => step.line)).toEqual(
            fallbackArc("short", "challenge").map((beat) => beat.line),
        );
    });

    it("is locked Hard feeling when the caller does not say otherwise", () => {
        const blueprint = buildBlueprint({
            kind: "short",
            brief,
            profile,
            arc: { title: "Maths Day", beats: [] },
            storyline: { shape: "challenge", takeaway: "I can." },
        });
        expect(blueprint.storyline).toMatchObject({
            shape: "hard_feeling",
            takeaway: null,
            locked: true,
        });
    });
});
