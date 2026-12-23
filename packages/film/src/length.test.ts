import { describe, expect, it } from "vitest";

import {
    COVER_SECONDS,
    CROSSFADE_SECONDS,
    MAX_CLIP_SECONDS,
    SHOT_TAIL_SECONDS,
    clipLength,
    filmSeconds,
    pageSeconds,
} from "./length";

describe("Page length rule (FM2)", () => {
    it("a Page runs its Narration plus a breath, 1.5 s", () => {
        expect(pageSeconds({ narrationSeconds: 6.2 })).toBeCloseTo(7.7);
    });

    it("never shorter than 4 s, even with a short or absent Narration", () => {
        expect(pageSeconds({ narrationSeconds: 1 })).toBe(4);
        expect(pageSeconds({ narrationSeconds: 2.5 })).toBe(4);
        expect(pageSeconds({})).toBe(4);
    });

    it("exactly at the minimum: 2.5 s of Narration is a 4 s Page", () => {
        expect(pageSeconds({ narrationSeconds: 2.5 })).toBe(4);
        expect(pageSeconds({ narrationSeconds: 2.6 })).toBeCloseTo(4.1);
    });

    it("the Cover is 3 s and the crossfade 0.6 s", () => {
        expect(COVER_SECONDS).toBe(3);
        expect(CROSSFADE_SECONDS).toBe(0.6);
    });

    it("a Film runs its clips end to end, less one crossfade per join", () => {
        expect(filmSeconds([3, 4, 6.2])).toBeCloseTo(12);
        expect(filmSeconds([5])).toBe(5);
        expect(filmSeconds([])).toBe(0);
    });
});

describe("clip-length rule (SM19)", () => {
    const lengths = [6, 10];

    it("a Shot is its Narration plus a tail, rounded up to a supported length", () => {
        expect(SHOT_TAIL_SECONDS).toBe(1);
        expect(clipLength({ narrationSeconds: 3.2, lengths })).toEqual({
            seconds: 6,
            rewrite: false,
        });
        expect(clipLength({ narrationSeconds: 5, lengths })).toEqual({
            seconds: 6,
            rewrite: false,
        });
        expect(clipLength({ narrationSeconds: 5.1, lengths })).toEqual({
            seconds: 10,
            rewrite: false,
        });
    });

    it("anything past ten seconds is capped and flagged for a rewrite", () => {
        expect(MAX_CLIP_SECONDS).toBe(10);
        expect(clipLength({ narrationSeconds: 9.5, lengths })).toEqual({
            seconds: 10,
            rewrite: true,
        });
    });

    it("never asks for a supported length past the cap", () => {
        expect(
            clipLength({ narrationSeconds: 4, lengths: [5, 10, 15] }),
        ).toEqual({ seconds: 5, rewrite: false });
        expect(
            clipLength({ narrationSeconds: 12, lengths: [5, 10, 15] }),
        ).toEqual({ seconds: 10, rewrite: true });
    });

    it("refuses a model that offers nothing under the cap", () => {
        expect(() => clipLength({ narrationSeconds: 2, lengths: [12] })).toThrow(
            /no supported clip length/,
        );
    });
});
