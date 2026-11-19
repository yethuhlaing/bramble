import { describe, expect, test } from "vitest";

import {
    AGE_BANDS,
    SHORT_SKELETON_BEAT_COUNT,
    parseSkeleton,
    type Skeleton,
} from "./skeleton";

function makeBeat(id: string) {
    return {
        id,
        requiredVariables: ["childName"],
        variants: Object.fromEntries(
            AGE_BANDS.map((band) => [
                band,
                [
                    {
                        id: `${id}-${band}-a`,
                        guidance: `The hero faces ${id}, told for ages ${band}.`,
                    },
                ],
            ]),
        ),
    };
}

function makeSkeleton(kind: "full" | "short", beatCount: number): unknown {
    return {
        kind,
        beats: Array.from({ length: beatCount }, (_, i) =>
            makeBeat(`beat-${i + 1}`),
        ),
    };
}

describe("Skeleton contract", () => {
    test("a valid full Skeleton parses, keeping its Beats in authored order", () => {
        const skeleton: Skeleton = parseSkeleton(makeSkeleton("full", 10));

        expect(skeleton.kind).toBe("full");
        expect(skeleton.beats.map((b) => b.id)).toEqual([
            "beat-1",
            "beat-2",
            "beat-3",
            "beat-4",
            "beat-5",
            "beat-6",
            "beat-7",
            "beat-8",
            "beat-9",
            "beat-10",
        ]);
    });

    test("a Short Skeleton must have exactly six Beats", () => {
        expect(SHORT_SKELETON_BEAT_COUNT).toBe(6);
        expect(() => parseSkeleton(makeSkeleton("short", 5))).toThrow();
        expect(parseSkeleton(makeSkeleton("short", 6)).beats).toHaveLength(6);
    });

    test("a Beat missing a Variant for an Age Band is rejected", () => {
        const beat = makeBeat("beat-1") as {
            variants: Record<string, unknown>;
        };
        delete beat.variants[AGE_BANDS[0]];
        const skeleton = { kind: "full", beats: [beat] };

        expect(() => parseSkeleton(skeleton)).toThrow();
    });
});
