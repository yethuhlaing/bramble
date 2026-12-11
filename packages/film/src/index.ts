/**
 * `@bramble/film` (FM2, ADR 0013): everything that turns a Story's Pages
 * into a Film, with no knowledge of the database or the router.
 *
 * - the frame baker, a pure function of Page content + Format + options;
 * - the Camera Move and Page length rules, pure and model-free;
 * - the `Stitcher` interface, its ffmpeg implementation and the fake
 *   (also on `@bramble/film/testing`) the harness exposes;
 * - the Ambience assets, one per Mood.
 */
export { readAmbience, ambiencePath } from "./ambience";
export {
    CAMERA_MOVE_KINDS,
    cameraMove,
    type CameraMove,
    type CameraMoveInput,
    type CameraMoveKind,
} from "./camera";
export {
    createFakeStitcher,
    type FakeStitcher,
    type FakeStitcherOptions,
} from "./fake";
export { FfmpegError, createStitcher, type StitcherConfig } from "./ffmpeg";
export {
    FRAME_SIZE,
    bakeFrame,
    type FrameInput,
    type FrameOptions,
    type FrameSize,
} from "./frame";
export {
    COVER_SECONDS,
    CROSSFADE_SECONDS,
    MIN_PAGE_SECONDS,
    NARRATION_TAIL_SECONDS,
    filmSeconds,
    pageSeconds,
} from "./length";
export type { AssembleRequest, ClipRequest, Probe, Stitcher } from "./stitcher";
