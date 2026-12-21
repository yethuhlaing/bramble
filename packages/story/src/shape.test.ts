import { describe, expect, it } from "vitest";

import {
    ARC_BEAT_COUNTS,
    ARC_LABEL_MAX_LENGTH,
    ARC_LINE_MAX_LENGTH,
    arcBeatSchema,
    fallbackArc,
} from "./arc";
import {
    fallbackPremise,
    HARD_FEELING,
    INVENTIVE_SHAPE_IDS,
    isLockedToHardFeeling,
    SHAPE_IDS,
    SHAPES,
    shapeBeatSlots,
} from "./shape";
import { SKELETON_KINDS } from "./skeleton";

/** The six- and twelve-Beat plain arc every Story had before Shapes (SM2). */
const TODAY_SHORT = [
    "ordinary-world",
    "something-changes",
    "the-feeling",
    "someone-notices",
    "the-try",
    "a-new-ordinary",
];
const TODAY_FULL = [
    "ordinary-world",
    "a-change-is-coming",
    "something-changes",
    "the-questions",
    "the-feeling",
    "the-waiting",
    "the-wobble",
    "someone-notices",
    "saying-it-out-loud",
    "the-try",
    "something-of-their-own",
    "a-new-ordinary",
];

describe("the Shape table", () => {
    it("gives every Shape exactly six Beat slots for a Short Story and twelve for a Full one", () => {
        for (const id of SHAPE_IDS) {
            expect(shapeBeatSlots(id, "short")).toHaveLength(6);
            expect(shapeBeatSlots(id, "full")).toHaveLength(12);
            for (const kind of SKELETON_KINDS) {
                expect(fallbackArc(kind, id)).toHaveLength(
                    ARC_BEAT_COUNTS[kind],
                );
            }
        }
    });

    it("gives every Shape a plain arc of each length within the Arc caps, with unique ids", () => {
        for (const id of SHAPE_IDS) {
            for (const kind of SKELETON_KINDS) {
                const arc = fallbackArc(kind, id);
                for (const beat of arc) {
                    expect(arcBeatSchema.safeParse(beat).success).toBe(true);
                    expect(beat.line.length).toBeLessThanOrEqual(
                        ARC_LINE_MAX_LENGTH,
                    );
                    expect(beat.label.length).toBeLessThanOrEqual(
                        ARC_LABEL_MAX_LENGTH,
                    );
                }
                expect(new Set(arc.map((beat) => beat.id)).size).toBe(
                    arc.length,
                );
            }
        }
    });

    it("keeps each twelve-Beat arc's ends the six-Beat arc's ends, the middle carrying the length", () => {
        for (const id of SHAPE_IDS) {
            const short = fallbackArc("short", id).map((beat) => beat.id);
            const full = fallbackArc("full", id).map((beat) => beat.id);
            expect(full[0]).toBe(short[0]);
            expect(full.at(-1)).toBe(short.at(-1));
            // Every six-Beat moment is in the twelve, in the same order.
            expect(full.filter((beatId) => short.includes(beatId))).toEqual(
                short,
            );
        }
    });

    it("makes Hard feeling today's plain arc, and the default", () => {
        expect(fallbackArc("short", HARD_FEELING).map((b) => b.id)).toEqual(
            TODAY_SHORT,
        );
        expect(fallbackArc("full", HARD_FEELING).map((b) => b.id)).toEqual(
            TODAY_FULL,
        );
        expect(fallbackArc("short")).toEqual(
            fallbackArc("short", HARD_FEELING),
        );
        expect(fallbackArc("full")).toEqual(fallbackArc("full", HARD_FEELING));
    });

    it("hands out copies, so a caller cannot edit the table", () => {
        const arc = fallbackArc("short", "challenge");
        arc[0]!.line = "changed";
        expect(fallbackArc("short", "challenge")[0]!.line).not.toBe("changed");
    });

    it("lets Hard feeling carry no Takeaway and invent nothing; the other four carry one and may invent", () => {
        const hard = SHAPES.hard_feeling;
        expect(hard.carriesTakeaway).toBe(false);
        expect(hard.allowsInvention).toBe(false);
        expect(hard.fallbackTakeaway).toBeNull();

        for (const id of INVENTIVE_SHAPE_IDS) {
            const shape = SHAPES[id];
            expect(shape.carriesTakeaway).toBe(true);
            expect(shape.allowsInvention).toBe(true);
            expect(shape.fallbackTakeaway?.trim().length).toBeGreaterThan(0);
        }
    });

    it("writes a plain premise for every Shape, naming the Child", () => {
        for (const id of SHAPE_IDS) {
            expect(fallbackPremise(id, "Ayla")).toContain("Ayla");
            expect(fallbackPremise(id, "Ayla")).not.toContain("{name}");
        }
    });
});

describe("the heavy-topic lock", () => {
    it("locks every heavy category to Hard feeling", () => {
        for (const category of [
            "loss_or_death",
            "serious_illness",
            "separation",
            "abuse_adjacent",
            "fear",
        ]) {
            expect(isLockedToHardFeeling(category)).toBe(true);
        }
    });

    it("locks a missing or unknown category, so a failed classification is never a 'try harder' Story", () => {
        expect(isLockedToHardFeeling(null)).toBe(true);
        expect(isLockedToHardFeeling(undefined)).toBe(true);
        expect(isLockedToHardFeeling("")).toBe(true);
        expect(isLockedToHardFeeling("grief_but_spelt_oddly")).toBe(true);
    });

    it("leaves an everyday category unlocked", () => {
        for (const category of ["everyday", "school", "friendship"]) {
            expect(isLockedToHardFeeling(category)).toBe(false);
        }
    });
});
