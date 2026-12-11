import { describe, expect, it } from "vitest";

import {
    COVER_SECONDS,
    CROSSFADE_SECONDS,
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
