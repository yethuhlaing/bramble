import { describe, expect, it } from "vitest";

import {
    acceptArc,
    ARC_BEAT_COUNTS,
    ARC_LINE_MAX_LENGTH,
    composedArcSchemaFor,
    fallbackArc,
    skeletonFromArc,
} from "./arc";
import { buildPagePlan, type EngineProfile } from "./engine";
import { skeletonSchema } from "./skeleton";

const beats = (count: number, prefix = "beat") =>
    Array.from({ length: count }, (_, index) => ({
        id: `${prefix}-${index + 1}`,
        label: `Beat ${index + 1}`,
        line: `Something happens, number ${index + 1}.`,
    }));

const profile: EngineProfile = {
    name: "Maya",
    pronouns: "she/her",
    ageBand: "5-7",
    readingLevel: "early_reader",
    familyStructure: "single_parent",
    worldDetails: { comfortObject: "Bunny" },
};

describe("composedArcSchemaFor", () => {
    it("fixes the page count exactly, for each kind", () => {
        const short = composedArcSchemaFor("short");
        expect(
            short.safeParse({ title: "A Story", beats: beats(6) }).success,
        ).toBe(true);
        expect(
            short.safeParse({ title: "A Story", beats: beats(5) }).success,
        ).toBe(false);
        expect(
            short.safeParse({ title: "A Story", beats: beats(7) }).success,
        ).toBe(false);
        expect(
            composedArcSchemaFor("full").safeParse({
                title: "A Story",
                beats: beats(ARC_BEAT_COUNTS.full),
            }).success,
        ).toBe(true);
    });

    it("refuses a line long enough to be the page itself", () => {
        const arc = {
            title: "A Story",
            beats: beats(6).map((beat, index) =>
                index === 0
                    ? { ...beat, line: "a".repeat(ARC_LINE_MAX_LENGTH + 1) }
                    : beat,
            ),
        };
        expect(composedArcSchemaFor("short").safeParse(arc).success).toBe(
            false,
        );
    });

    it("refuses an id that is not a usable key", () => {
        const arc = {
            title: "A Story",
            beats: beats(6).map((beat, index) =>
                index === 0 ? { ...beat, id: "Not A Slug" } : beat,
            ),
        };
        expect(composedArcSchemaFor("short").safeParse(arc).success).toBe(
            false,
        );
    });
});

describe("acceptArc", () => {
    it("keeps the agent's arc when it is whole", () => {
        const { arc, composed } = acceptArc({
            kind: "short",
            proposed: { title: "The Deep End", beats: beats(6) },
            childName: "Maya",
        });
        expect(composed).toBe(true);
        expect(arc.title).toBe("The Deep End");
        expect(arc.beats).toHaveLength(6);
    });

    it("fills a short list from the plain arc, by position", () => {
        const { arc } = acceptArc({
            kind: "short",
            proposed: { title: "The Deep End", beats: beats(2) },
            childName: "Maya",
        });
        const plain = fallbackArc("short");
        expect(arc.beats).toHaveLength(6);
        expect(arc.beats[0]?.id).toBe("beat-1");
        expect(arc.beats[5]?.id).toBe(plain[5]?.id);
    });

    it("is the plain arc when nothing was composed at all", () => {
        const { arc, composed } = acceptArc({
            kind: "short",
            proposed: undefined,
            childName: "Maya",
        });
        expect(composed).toBe(false);
        expect(arc.title).toBe("A story for Maya");
        expect(arc.beats).toEqual(fallbackArc("short"));
    });

    it("makes duplicated ids unique rather than dropping a page", () => {
        const { arc } = acceptArc({
            kind: "short",
            proposed: {
                title: "The Deep End",
                beats: beats(6).map((beat) => ({ ...beat, id: "same" })),
            },
            childName: "Maya",
        });
        expect(new Set(arc.beats.map((beat) => beat.id)).size).toBe(6);
    });

    it("always has the kind's exact page count", () => {
        for (const kind of ["short", "full"] as const) {
            const { arc } = acceptArc({
                kind,
                proposed: { title: "x", beats: beats(100) },
                childName: "Maya",
            });
            expect(arc.beats).toHaveLength(ARC_BEAT_COUNTS[kind]);
        }
    });
});

describe("fallbackArc", () => {
    it("is a complete, usable arc for each kind", () => {
        for (const kind of ["short", "full"] as const) {
            const plain = fallbackArc(kind);
            expect(plain).toHaveLength(ARC_BEAT_COUNTS[kind]);
            expect(new Set(plain.map((beat) => beat.id)).size).toBe(
                plain.length,
            );
            expect(plain.every((beat) => beat.line.length > 0)).toBe(true);
        }
    });
});

describe("skeletonFromArc", () => {
    it("is a valid Skeleton the engine already knows how to plan", () => {
        const { arc } = acceptArc({
            kind: "short",
            proposed: { title: "The Deep End", beats: beats(6) },
            childName: "Maya",
        });
        const skeleton = skeletonFromArc(arc.beats, "short");
        expect(skeletonSchema.safeParse(skeleton).success).toBe(true);
    });

    it("plans a page whose whole text is written, not filled in", () => {
        const { arc } = acceptArc({
            kind: "short",
            proposed: { title: "The Deep End", beats: beats(6) },
            childName: "Maya",
        });
        const plan = buildPagePlan(
            skeletonFromArc(arc.beats, "short"),
            profile,
            {},
            {
                steers: Object.fromEntries(
                    arc.beats.map((beat) => [beat.id, beat.line]),
                ),
                context: {
                    title: arc.title,
                    summary: "Maya dreads swimming.",
                    cast: ["Maya", "their parent"],
                    arc: arc.beats,
                },
            },
        );

        expect(plan.pageCount).toBe(6);
        const first = plan.pages[0]!;
        // One slot, and the template is nothing but that slot: there is no
        // authored sentence left for the page to be built around.
        expect(first.slots).toHaveLength(1);
        expect(first.template.trim()).toBe("{{slot:narration}}");
        expect(first.prompt).toContain("This is page 1 of 6");
        expect(first.prompt).toContain("Something happens, number 1.");
        // The Child reaches the page through the prompt, since a composed
        // Beat declares no variables to interpolate.
        expect(first.prompt).toContain("Maya");
        expect(first.prompt).toContain("Bunny");
        // And the whole plan is there, so page four follows page three.
        expect(first.prompt).toContain("Something happens, number 4.");
    });
});
