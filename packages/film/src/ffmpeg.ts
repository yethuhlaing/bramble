import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import ffmpegStatic from "ffmpeg-static";

import type { CameraMove } from "./camera";
import { FRAME_SIZE } from "./frame";
import { CROSSFADE_SECONDS } from "./length";
import type {
    AssembleRequest,
    ClipRequest,
    Probe,
    ShotRequest,
    Stitcher,
} from "./stitcher";

/**
 * The ffmpeg stitcher (FM2, ADR 0013): the one static binary that turns a
 * baked frame into a moving clip and clips into a Film. Each call is one
 * ffmpeg process bounded to one Page's work or one assemble, so a job step
 * stays inside platform limits.
 *
 * - `clip`: `zoompan` moves the still by the Camera Move over the Page's
 *   seconds; the Narration (or silence) is padded to the same length so
 *   every clip carries an audio stream and the assemble is uniform.
 * - `shot`: a generated clip scaled up to the frame (cropped to fill, its
 *   last frame held if it runs short), its own audio dropped and the
 *   Narration padded under it, so a Shot joins exactly as a Page does.
 * - `assemble`: `xfade`/`acrossfade` between clips, Ambience looped under
 *   at −14 dB, a 2 s fade at the end, `loudnorm` so every Film plays at
 *   the same level.
 * - `probe`: reads the duration and audio stream back from the bytes.
 *
 * Takes an explicit config, never `process.env`; the binary path defaults
 * to `ffmpeg-static`'s download.
 */

export type StitcherConfig = {
    /** Path to an ffmpeg binary; defaults to the one `ffmpeg-static` ships. */
    ffmpegPath?: string;
    /** Output frame rate. Default 25. */
    fps?: number;
};

const run = promisify(execFile);

type Stage = "clip" | "shot" | "assemble" | "probe";
const SAMPLE_RATE = 48000;
const END_FADE_SECONDS = 2;
const AMBIENCE_DB = -14;

export class FfmpegError extends Error {
    constructor(
        public readonly stage: Stage,
        public readonly stderr: string,
        cause: unknown,
    ) {
        super(
            `ffmpeg ${stage} failed: ${stderr.trim().split("\n").slice(-3).join(" | ")}`,
            { cause },
        );
        this.name = "FfmpegError";
    }
}

/**
 * `zoompan` expressions for a move. The still is upscaled first so the
 * crop window moves in sub-pixel steps of the output; `on` is the output
 * frame index and `N` the frame count, so every move finishes exactly as
 * the Page ends.
 */
function zoompanFor(
    move: CameraMove,
    frames: number,
): { z: string; x: string; y: string } {
    const n = Math.max(frames - 1, 1);
    const t = `(on/${n})`;
    const s = move.speed.toFixed(4);
    const half = (move.speed / 2).toFixed(4);
    const centred = { x: "iw/2-(iw/zoom/2)", y: "ih/2-(ih/zoom/2)" };
    switch (move.kind) {
        case "push_in":
            return { z: `1+${s}*${t}`, ...centred };
        case "settle":
            return { z: `1+${s}*(1-${t})`, ...centred };
        case "drift_left":
            // Window slides from the right edge to the left, with a gentle push.
            return {
                z: `1+${s}+${half}*${t}`,
                x: `(iw-iw/zoom)*(1-${t})`,
                y: centred.y,
            };
        case "drift_right":
            return {
                z: `1+${s}+${half}*${t}`,
                x: `(iw-iw/zoom)*${t}`,
                y: centred.y,
            };
    }
}

async function withWorkdir<T>(work: (dir: string) => Promise<T>): Promise<T> {
    const dir = await mkdtemp(join(tmpdir(), "bramble-film-"));
    try {
        return await work(dir);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

function parseProbe(stderr: string): Probe {
    const duration = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
    if (!duration) throw new Error("ffmpeg probe: no duration in output");
    const [, h, m, s] = duration;
    const durationSeconds = Number(h) * 3600 + Number(m) * 60 + Number(s);
    return {
        durationSeconds: Math.round(durationSeconds * 100) / 100,
        hasAudio: /Stream #\d+:\d+.*: Audio:/.test(stderr),
    };
}

export function createStitcher(config: StitcherConfig = {}): Stitcher {
    const ffmpeg: string | null = config.ffmpegPath ?? ffmpegStatic;
    if (!ffmpeg)
        throw new Error(
            "ffmpeg binary not found: install ffmpeg-static or pass ffmpegPath",
        );
    const binary: string = ffmpeg;
    const fps = config.fps ?? 25;

    async function exec(stage: Stage, args: string[]) {
        try {
            return await run(
                binary,
                ["-hide_banner", "-nostdin", "-y", ...args],
                {
                    maxBuffer: 64 * 1024 * 1024,
                },
            );
        } catch (error) {
            const stderr =
                typeof error === "object" && error && "stderr" in error
                    ? String(error.stderr)
                    : "";
            throw new FfmpegError(stage, stderr, error);
        }
    }

    async function probeFile(path: string): Promise<Probe> {
        // ffmpeg-static ships no ffprobe; `-f null` decodes nothing of
        // consequence and prints the header we need.
        const { stderr } = await exec("probe", [
            "-i",
            path,
            "-t",
            "0.01",
            "-f",
            "null",
            "-",
        ]);
        return parseProbe(stderr);
    }

    return {
        clip(request: ClipRequest) {
            return withWorkdir(async (dir) => {
                const { width, height } = FRAME_SIZE[request.format];
                const frames = Math.max(1, Math.round(request.seconds * fps));
                const { z, x, y } = zoompanFor(request.move, frames);
                const framePath = join(dir, "frame.png");
                const outPath = join(dir, "clip.mp4");
                await writeFile(framePath, request.frame);

                const inputs = ["-i", framePath];
                let audio: string;
                if (request.narration) {
                    const narrationPath = join(dir, "narration");
                    await writeFile(narrationPath, request.narration);
                    inputs.push("-i", narrationPath);
                    audio = `[1:a]aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=stereo,apad,atrim=0:${request.seconds},asetpts=PTS-STARTPTS[a]`;
                } else {
                    inputs.push(
                        "-f",
                        "lavfi",
                        "-i",
                        `anullsrc=r=${SAMPLE_RATE}:cl=stereo`,
                    );
                    audio = `[1:a]atrim=0:${request.seconds},asetpts=PTS-STARTPTS[a]`;
                }
                const video =
                    `[0:v]scale=${width * 2}:${height * 2}:flags=lanczos,` +
                    `zoompan=z='${z}':x='${x}':y='${y}':d=${frames}:s=${width}x${height}:fps=${fps},` +
                    `format=yuv420p[v]`;

                await exec("clip", [
                    ...inputs,
                    "-filter_complex",
                    `${video};${audio}`,
                    "-map",
                    "[v]",
                    "-map",
                    "[a]",
                    "-t",
                    String(request.seconds),
                    "-r",
                    String(fps),
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    "-movflags",
                    "+faststart",
                    outPath,
                ]);
                return new Uint8Array(await readFile(outPath));
            });
        },

        shot(request: ShotRequest) {
            return withWorkdir(async (dir) => {
                const { width, height } = request.scaleTo;
                const seconds = request.seconds;
                const clipPath = join(dir, "generated.mp4");
                const narrationPath = join(dir, "narration");
                const outPath = join(dir, "shot.mp4");
                await writeFile(clipPath, request.clip);
                await writeFile(narrationPath, request.narration);

                // Scaled to cover the frame and cropped to it, so a model
                // that returns a near-miss aspect never letterboxes; the
                // last frame is held if the clip runs short of its length.
                const video =
                    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,` +
                    `crop=${width}:${height},fps=${fps},` +
                    `tpad=stop_mode=clone:stop_duration=${seconds},` +
                    `trim=0:${seconds},setpts=PTS-STARTPTS,format=yuv420p[v]`;
                // Only the Narration is heard: the clip's own audio, if the
                // model returned any, is never mapped.
                const audio = `[1:a]aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=stereo,apad,atrim=0:${seconds},asetpts=PTS-STARTPTS[a]`;

                await exec("shot", [
                    "-i",
                    clipPath,
                    "-i",
                    narrationPath,
                    "-filter_complex",
                    `${video};${audio}`,
                    "-map",
                    "[v]",
                    "-map",
                    "[a]",
                    "-t",
                    String(seconds),
                    "-r",
                    String(fps),
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    "-movflags",
                    "+faststart",
                    outPath,
                ]);
                return new Uint8Array(await readFile(outPath));
            });
        },

        assemble(request: AssembleRequest) {
            return withWorkdir(async (dir) => {
                if (request.clips.length === 0)
                    throw new Error("assemble: a Film needs at least one clip");
                const clipPaths = await Promise.all(
                    request.clips.map(async (bytes, index) => {
                        const path = join(dir, `clip-${index}.mp4`);
                        await writeFile(path, bytes);
                        return path;
                    }),
                );
                const durations = await Promise.all(
                    clipPaths.map((p) =>
                        probeFile(p).then((r) => r.durationSeconds),
                    ),
                );
                const total =
                    durations.reduce((sum, d) => sum + d, 0) -
                    CROSSFADE_SECONDS * (durations.length - 1);

                const inputs = clipPaths.flatMap((p) => ["-i", p]);
                const filters: string[] = [];
                // Chain the crossfades: each offset is where the next clip starts, overlaps subtracted.
                let v = "[0:v]";
                let a = "[0:a]";
                let elapsed = durations[0] ?? 0;
                for (let i = 1; i < clipPaths.length; i += 1) {
                    const offset = Math.max(0, elapsed - CROSSFADE_SECONDS);
                    filters.push(
                        `${v}[${i}:v]xfade=transition=fade:duration=${CROSSFADE_SECONDS}:offset=${offset.toFixed(3)}[v${i}]`,
                        `${a}[${i}:a]acrossfade=d=${CROSSFADE_SECONDS}[a${i}]`,
                    );
                    v = `[v${i}]`;
                    a = `[a${i}]`;
                    elapsed = offset + (durations[i] ?? 0);
                }

                let mixed = a;
                if (request.ambience) {
                    const ambiencePath = join(dir, "ambience");
                    await writeFile(ambiencePath, request.ambience);
                    inputs.push("-i", ambiencePath);
                    const amb = clipPaths.length;
                    // `aloop` rather than `-stream_loop`: a looped input
                    // re-probes at every wrap and ffmpeg then tries to
                    // reinitialise the graph, which fails mid-stream.
                    filters.push(
                        `[${amb}:a]aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=stereo,aloop=loop=-1:size=${SAMPLE_RATE * 600},atrim=0:${total.toFixed(3)},asetpts=PTS-STARTPTS,volume=${AMBIENCE_DB}dB[amb]`,
                        `${a}[amb]amix=inputs=2:duration=first:normalize=0[mix]`,
                    );
                    mixed = "[mix]";
                }
                const fadeStart = Math.max(0, total - END_FADE_SECONDS).toFixed(
                    3,
                );
                filters.push(
                    `${mixed}afade=t=out:st=${fadeStart}:d=${END_FADE_SECONDS},loudnorm=I=-16:TP=-1.5:LRA=11,aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=stereo[aout]`,
                    `${v}format=yuv420p[vout]`,
                );

                const outPath = join(dir, "film.mp4");
                await exec("assemble", [
                    ...inputs,
                    "-filter_complex",
                    filters.join(";"),
                    "-map",
                    "[vout]",
                    "-map",
                    "[aout]",
                    "-t",
                    total.toFixed(3),
                    "-r",
                    String(fps),
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    "-movflags",
                    "+faststart",
                    outPath,
                ]);
                return new Uint8Array(await readFile(outPath));
            });
        },

        probe(bytes: Uint8Array) {
            return withWorkdir(async (dir) => {
                const path = join(dir, "probe.bin");
                await writeFile(path, bytes);
                return probeFile(path);
            });
        },
    };
}
