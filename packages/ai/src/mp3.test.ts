import { describe, expect, it } from "vitest";

import { mp3DurationSeconds } from "./mp3";

/**
 * One MPEG-1 Layer III frame at 44.1 kHz / 128 kbps, no padding: the header
 * is `FF FB 90 00` and the frame is 417 bytes long. 1152 samples per frame.
 */
function cbrFrame(): number[] {
    return [0xff, 0xfb, 0x90, 0x00, ...new Array<number>(413).fill(0)];
}

/** An ID3v2 tag with a 10-byte body, as encoders prepend. */
function id3v2(): number[] {
    return [
        0x49,
        0x44,
        0x33,
        0x04,
        0x00,
        0x00,
        0x00,
        0x00,
        0x00,
        0x0a,
        ...new Array<number>(10).fill(0),
    ];
}

describe("mp3DurationSeconds", () => {
    it("sums the frames: ten 44.1 kHz frames are 11520 samples", () => {
        const bytes = new Uint8Array(
            Array.from({ length: 10 }, cbrFrame).flat(),
        );

        expect(mp3DurationSeconds(bytes)).toBeCloseTo(11520 / 44100, 5);
    });

    it("skips a leading ID3v2 tag", () => {
        const bytes = new Uint8Array([
            ...id3v2(),
            ...cbrFrame(),
            ...cbrFrame(),
        ]);

        expect(mp3DurationSeconds(bytes)).toBeCloseTo(2304 / 44100, 5);
    });

    it("returns null for bytes with no frame in them", () => {
        expect(mp3DurationSeconds(new Uint8Array([1, 2, 3, 4, 5]))).toBeNull();
    });
});
