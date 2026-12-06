import { describe, expect, it } from "vitest";

import { MOODS } from "@bramble/story/settings";

import { readAmbience } from "./ambience";

describe("Ambience assets (FM2)", () => {
    it.each(MOODS)(
        "has a track for the %s Mood that ffmpeg can read",
        async (mood) => {
            const bytes = await readAmbience(mood);
            expect(bytes.length).toBeGreaterThan(44);
            // A RIFF/WAVE header, until the licensed tracks land (see assets/ambience/README.md).
            expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("RIFF");
        },
    );
});
