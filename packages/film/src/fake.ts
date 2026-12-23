import { filmSeconds } from "./length";
import type {
    AssembleRequest,
    ClipRequest,
    Probe,
    ShotRequest,
    Stitcher,
} from "./stitcher";

/**
 * In-memory `Stitcher` for tests. Implements the same interface as the
 * ffmpeg-backed one so they are substitutable by construction. Records
 * every call and hands back small deterministic bytes that `probe` can
 * read back, so a test can assert on the Film a Guardian would get (its
 * length, its audio) without ffmpeg ever running in the suite.
 *
 * Its arithmetic is the real stitcher's: an assembled Film is the sum of
 * its clips less one crossfade per join, because consecutive clips overlap
 * while they fade. A fake that answered the plain sum would pass a length
 * check the real Film fails.
 */

export type FakeStitcherOptions = {
    /** Whether probed output reports an audio stream. Default true. */
    hasAudio?: boolean;
};

export type FakeStitcher = Stitcher & {
    readonly calls: {
        readonly clips: ReadonlyArray<ClipRequest>;
        readonly shots: ReadonlyArray<ShotRequest>;
        readonly assembles: ReadonlyArray<AssembleRequest>;
        readonly probes: number;
    };
    /**
     * Make the next probes answer with these fields instead of the truth,
     * so a job's "is this Film sound?" check can be seen to fire. Null
     * restores honest answers.
     */
    forceProbe(probe: Partial<Probe> | null): void;
    reset(): void;
};

const PREFIX = "bramble-fake-";

function encode(kind: "clip" | "film", payload: Record<string, unknown>) {
    return new TextEncoder().encode(
        `${PREFIX}${kind}:${JSON.stringify(payload)}`,
    );
}

function decode(bytes: Uint8Array): { kind: string; seconds: number } {
    const text = new TextDecoder().decode(bytes);
    if (!text.startsWith(PREFIX))
        throw new Error("fake stitcher: not a fake clip or film");
    const colon = text.indexOf(":");
    const kind = text.slice(PREFIX.length, colon);
    const payload = JSON.parse(text.slice(colon + 1)) as { seconds: number };
    return { kind, seconds: payload.seconds };
}

export function createFakeStitcher(
    options: FakeStitcherOptions = {},
): FakeStitcher {
    const hasAudio = options.hasAudio ?? true;
    const clips: ClipRequest[] = [];
    const shots: ShotRequest[] = [];
    const assembles: AssembleRequest[] = [];
    let probes = 0;
    let forced: Partial<Probe> | null = null;

    return {
        calls: {
            get clips() {
                return clips;
            },
            get shots() {
                return shots;
            },
            get assembles() {
                return assembles;
            },
            get probes() {
                return probes;
            },
        },
        async clip(request) {
            clips.push(request);
            return encode("clip", {
                seconds: request.seconds,
                move: request.move,
                format: request.format,
                narrated: Boolean(request.narration),
            });
        },
        async shot(request) {
            shots.push(request);
            return encode("clip", {
                seconds: request.seconds,
                size: request.scaleTo,
                narrated: true,
            });
        },
        async assemble(request) {
            assembles.push(request);
            const seconds = filmSeconds(
                request.clips.map((clip) => decode(clip).seconds),
            );
            return encode("film", {
                seconds: Math.round(seconds * 1000) / 1000,
                clips: request.clips.length,
                ambient: Boolean(request.ambience),
                format: request.format,
            });
        },
        async probe(bytes) {
            probes += 1;
            const truth: Probe = {
                durationSeconds: decode(bytes).seconds,
                hasAudio,
            };
            return { ...truth, ...forced };
        },
        forceProbe(probe) {
            forced = probe;
        },
        reset() {
            clips.length = 0;
            shots.length = 0;
            assembles.length = 0;
            probes = 0;
            forced = null;
        },
    };
}
