import type { Format } from "@bramble/story/settings";

import type { CameraMove } from "./camera";
import type { FrameSize } from "./frame";

/**
 * The stitcher interface (FM2, ADR 0013). The frame is the asset; the
 * stitcher behind it is swappable. Bounded calls — one Page's clip, one
 * Shot's clip, one assemble — so a job step stays inside platform limits,
 * plus a probe so a job can check what it made before it is kept.
 */

export type ClipRequest = {
    /** The baked frame: a PNG at the Format's pixel size. */
    frame: Uint8Array;
    /** Encoded Narration audio (mp3/wav…); absent on the Cover. */
    narration?: Uint8Array | null;
    move: CameraMove;
    /** How long the Page stays on screen, from the Page length rule. */
    seconds: number;
    format: Format;
};

/**
 * One Shot of a Film (SM19): a clip the video model animated, made ready
 * to join the others. The model's own audio is discarded; the Narration is
 * the only sound.
 */
export type ShotRequest = {
    /** The generated clip, at the model's own (low) resolution. */
    clip: Uint8Array;
    /** What the clip is scaled to: the Format's frame size. */
    scaleTo: FrameSize;
    /** The Shot's spoken Narration, padded with silence to `seconds`. */
    narration: Uint8Array;
    /** How long the Shot runs: the clip length it was animated for. */
    seconds: number;
};

export type AssembleRequest = {
    /** Clips in Page order, each from `clip`. */
    clips: Uint8Array[];
    /** Encoded Ambience audio, looped and ducked under the Narration. */
    ambience?: Uint8Array | null;
    format: Format;
};

export type Probe = {
    durationSeconds: number;
    hasAudio: boolean;
};

export interface Stitcher {
    /** One Page's clip: the frame moved by the camera, its Narration under it. */
    clip(request: ClipRequest): Promise<Uint8Array>;
    /** One Shot's clip: scaled to the frame, its Narration as the sound. */
    shot(request: ShotRequest): Promise<Uint8Array>;
    /** The whole Film as mp4 bytes: clips crossfaded, Ambience mixed under. */
    assemble(request: AssembleRequest): Promise<Uint8Array>;
    /** What a clip or Film actually is, read back from its bytes. */
    probe(bytes: Uint8Array): Promise<Probe>;
}
