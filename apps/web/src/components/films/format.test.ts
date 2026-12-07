import { describe, expect, it } from "vitest";

import { durationLabel, filmAspect } from "./format";

/**
 * The player's frame follows the Format a Film was made at (spec: portrait
 * 1080×1920, landscape 1920×1080, square 1080×1080), so a portrait Film
 * stands up on a phone and a landscape one lies down on a TV.
 */
describe("filmAspect", () => {
    it("is the frame's own ratio for every Format", () => {
        expect(filmAspect("portrait")).toBe("9 / 16");
        expect(filmAspect("landscape")).toBe("16 / 9");
        expect(filmAspect("square")).toBe("1 / 1");
    });
});

describe("durationLabel", () => {
    it("reads as minutes and seconds", () => {
        expect(durationLabel(0)).toBe("0:00");
        expect(durationLabel(47)).toBe("0:47");
        expect(durationLabel(61.6)).toBe("1:02");
        expect(durationLabel(600)).toBe("10:00");
    });
});
