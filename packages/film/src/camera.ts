import type { Mood } from "@bramble/story/settings";

/**
 * The Camera Move rule (FM2, ADR 0013). A Film never generates motion: the
 * still art of a Page is moved by a camera, and which move it gets is a
 * pure function of the Page's position and the Story's Mood. No model
 * chooses it and the illustrator is never told about it, so Scene Notes
 * stay motion-free.
 *
 * Cover = slow push in. Pages alternate drift left / drift right with a
 * gentle push. The last page settles (push out). Brave and playful push
 * faster, cosy and gentle slower; silly sits in the middle.
 */

export const CAMERA_MOVE_KINDS = [
    "push_in",
    "drift_left",
    "drift_right",
    "settle",
] as const;
export type CameraMoveKind = (typeof CAMERA_MOVE_KINDS)[number];

export type CameraMove = {
    kind: CameraMoveKind;
    /**
     * How far the camera travels over the Page, as a fraction of the frame
     * (0.04 = a 4% push or drift). The stitcher turns it into `zoompan`
     * parameters against the Page's length in seconds.
     */
    speed: number;
};

export type CameraMoveInput = {
    /** Zero-based position among the Pages; ignored for the Cover. */
    pageIndex: number;
    pageCount: number;
    mood: Mood;
    isCover: boolean;
};

/** Travel per Page by Mood: the fraction of the frame the camera crosses. */
const SPEED_BY_MOOD: Record<Mood, number> = {
    brave: 0.08,
    playful: 0.08,
    silly: 0.06,
    cosy: 0.04,
    gentle: 0.04,
};

/** The Cover's push is slow whatever the Mood: it is a title card. */
const COVER_SPEED = 0.04;

export function cameraMove(input: CameraMoveInput): CameraMove {
    if (input.isCover) return { kind: "push_in", speed: COVER_SPEED };
    const speed = SPEED_BY_MOOD[input.mood];
    if (input.pageIndex >= input.pageCount - 1)
        return { kind: "settle", speed };
    return {
        kind: input.pageIndex % 2 === 0 ? "drift_left" : "drift_right",
        speed,
    };
}
