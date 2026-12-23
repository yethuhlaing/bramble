import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import ffmpegStatic from "ffmpeg-static";
import { describe, expect, it } from "vitest";

import { readAmbience } from "./ambience";
import { cameraMove } from "./camera";
import { createStitcher } from "./ffmpeg";
import { FRAME_SIZE, bakeFrame } from "./frame";
import { COVER_SECONDS, CROSSFADE_SECONDS, pageSeconds } from "./length";

/**
 * Opt in with `FILM_FFMPEG_INTEGRATION=1`. Real ffmpeg never runs in the
 * suite; this renders a two-page Film end to end for anyone touching the
 * filter graph.
 */
const enabled = process.env.FILM_FFMPEG_INTEGRATION === "1";

/** A 2.5 s tone standing in for a Narration. */
async function toneNarration(): Promise<Uint8Array> {
    const dir = await mkdtemp(join(tmpdir(), "bramble-film-test-"));
    try {
        const path = join(dir, "tone.wav");
        await promisify(execFile)(ffmpegStatic!, [
            "-y",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=2.5",
            "-c:a",
            "pcm_s16le",
            path,
        ]);
        return new Uint8Array(await readFile(path));
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

/** Six seconds of moving test card at 480p, standing in for a generated clip. */
async function generatedClip(): Promise<Uint8Array> {
    const dir = await mkdtemp(join(tmpdir(), "bramble-film-test-"));
    try {
        const path = join(dir, "generated.mp4");
        await promisify(execFile)(ffmpegStatic!, [
            "-y",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc=size=854x480:rate=24:duration=6",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=220:duration=6",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            "-shortest",
            path,
        ]);
        return new Uint8Array(await readFile(path));
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

describe.skipIf(!enabled)("ffmpeg stitcher (FM2, opt-in integration)", () => {
    it("makes a generated clip a Shot: scaled to the frame, the Narration its sound, its own length", async () => {
        const stitcher = createStitcher();
        const shot = await stitcher.shot({
            clip: await generatedClip(),
            scaleTo: FRAME_SIZE.portrait,
            narration: await toneNarration(),
            seconds: 6,
        });
        const probe = await stitcher.probe(shot);
        expect(probe.durationSeconds).toBeCloseTo(6, 0);
        expect(probe.hasAudio).toBe(true);

        const cover = await stitcher.clip({
            frame: await bakeFrame(
                { kind: "cover", title: "The Tiny Door", art: null },
                "portrait",
                { watermark: false },
            ),
            move: cameraMove({
                pageIndex: 0,
                pageCount: 1,
                mood: "gentle",
                isCover: true,
            }),
            seconds: COVER_SECONDS,
            format: "portrait",
        });
        const film = await stitcher.assemble({
            clips: [cover, shot],
            format: "portrait",
        });
        const assembled = await stitcher.probe(film);
        expect(
            Math.abs(
                assembled.durationSeconds -
                    (COVER_SECONDS + 6 - CROSSFADE_SECONDS),
            ),
        ).toBeLessThanOrEqual(1);
    }, 120_000);

    it("renders a two-page Film with Narration and Ambience of the expected length", async () => {
        const stitcher = createStitcher();
        const format = "portrait";
        const narration = await toneNarration();

        const coverFrame = await bakeFrame(
            { kind: "cover", title: "The Tiny Door", art: null },
            format,
            { watermark: true },
        );
        const pageFrame = await bakeFrame(
            {
                kind: "page",
                pageNumber: 1,
                text: "Zoë found a tiny door.",
                art: null,
            },
            format,
            { watermark: true },
        );

        const coverSeconds = COVER_SECONDS;
        const pageLength = pageSeconds({ narrationSeconds: 2.5 });
        const cover = await stitcher.clip({
            frame: coverFrame,
            move: cameraMove({
                pageIndex: 0,
                pageCount: 1,
                mood: "gentle",
                isCover: true,
            }),
            seconds: coverSeconds,
            format,
        });
        const page = await stitcher.clip({
            frame: pageFrame,
            narration,
            move: cameraMove({
                pageIndex: 0,
                pageCount: 1,
                mood: "gentle",
                isCover: false,
            }),
            seconds: pageLength,
            format,
        });
        expect((await stitcher.probe(cover)).durationSeconds).toBeCloseTo(
            coverSeconds,
            0,
        );
        expect((await stitcher.probe(page)).hasAudio).toBe(true);

        const film = await stitcher.assemble({
            clips: [cover, page],
            ambience: await readAmbience("gentle"),
            format,
        });
        const probe = await stitcher.probe(film);
        const expected = coverSeconds + pageLength - CROSSFADE_SECONDS;
        expect(Math.abs(probe.durationSeconds - expected)).toBeLessThanOrEqual(
            2,
        );
        expect(probe.hasAudio).toBe(true);
        // An mp4 with faststart: the `ftyp` box comes first.
        expect(new TextDecoder().decode(film.subarray(4, 8))).toBe("ftyp");
    }, 120_000);
});
