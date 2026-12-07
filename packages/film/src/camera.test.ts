import { describe, expect, it } from "vitest";

import { MOODS } from "@bramble/story/settings";

import { cameraMove, type CameraMove } from "./camera";

describe("Camera Move rule (FM2, ADR 0013)", () => {
    it("the Cover is a slow push in", () => {
        for (const mood of MOODS) {
            expect(
                cameraMove({ pageIndex: 0, pageCount: 6, mood, isCover: true })
                    .kind,
            ).toBe("push_in");
        }
    });

    it("pages alternate drift left / drift right by position", () => {
        const first = cameraMove({
            pageIndex: 0,
            pageCount: 6,
            mood: "gentle",
            isCover: false,
        });
        const second = cameraMove({
            pageIndex: 1,
            pageCount: 6,
            mood: "gentle",
            isCover: false,
        });
        const third = cameraMove({
            pageIndex: 2,
            pageCount: 6,
            mood: "gentle",
            isCover: false,
        });
        expect(first.kind).toBe("drift_left");
        expect(second.kind).toBe("drift_right");
        expect(third.kind).toBe("drift_left");
    });

    it("the last page settles", () => {
        for (const mood of MOODS) {
            expect(
                cameraMove({ pageIndex: 5, pageCount: 6, mood, isCover: false })
                    .kind,
            ).toBe("settle");
        }
    });

    it("a one-page Film still settles on its only page", () => {
        expect(
            cameraMove({
                pageIndex: 0,
                pageCount: 1,
                mood: "silly",
                isCover: false,
            }).kind,
        ).toBe("settle");
    });

    it("brave and playful push faster; cosy and gentle slower; silly in between", () => {
        const speedOf = (mood: (typeof MOODS)[number]) =>
            cameraMove({ pageIndex: 1, pageCount: 6, mood, isCover: false })
                .speed;
        expect(speedOf("brave")).toBeGreaterThan(speedOf("silly"));
        expect(speedOf("playful")).toBeGreaterThan(speedOf("silly"));
        expect(speedOf("silly")).toBeGreaterThan(speedOf("cosy"));
        expect(speedOf("silly")).toBeGreaterThan(speedOf("gentle"));
        expect(speedOf("brave")).toBe(speedOf("playful"));
        expect(speedOf("cosy")).toBe(speedOf("gentle"));
    });

    it("is deterministic for every position and Mood", () => {
        const seen = new Map<string, CameraMove>();
        for (const mood of MOODS) {
            for (const isCover of [true, false]) {
                for (let pageIndex = 0; pageIndex < 12; pageIndex += 1) {
                    const input = { pageIndex, pageCount: 12, mood, isCover };
                    const key = JSON.stringify(input);
                    const move = cameraMove(input);
                    expect(cameraMove(input)).toEqual(move);
                    seen.set(key, move);
                }
            }
        }
        expect(seen.size).toBe(MOODS.length * 2 * 12);
    });
});
