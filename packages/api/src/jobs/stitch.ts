import {
    FRAME_SIZE,
    filmSeconds,
    type CameraMove,
    type Stitcher,
} from "@bramble/film";
import { fanOut, type StepRunner } from "@bramble/jobs";
import type { Format } from "@bramble/story";
import type { Storage, StorageKey } from "@bramble/storage";

import { GuardianFacingError } from "../failure";

/**
 * Stitching a video (FM6, lifted in SM7, Shots in SM19).
 *
 * The one path that turns frames, generated clips and Narration into an
 * mp4: one step per clip — a still moved by its Camera Move, or a Shot's
 * generated clip scaled to the frame — each with its Narration under it,
 * one `assemble`, and one `probe` that checks the mp4 is the length its
 * clips add up to and has sound before anyone keeps it. Each step is one
 * bounded stitcher call, so it fits a serverless function's limits and
 * retries alone.
 *
 * It knows nothing of where the units came from: a Book's frozen Pages
 * (`readAlong`), a Film's Cover and its animated Shots (`animateFilm`),
 * and later a single Shot that would not animate (SM21) all hand it the
 * same units.
 */

/** What a Guardian is told when the video could not be put together. */
export const RENDER_FAILURE_REASON =
    "The film did not come out right when it was put together.";

/** How far the mp4 may stray from the length its clips add up to. */
export const DURATION_TOLERANCE_SECONDS = 2;

/**
 * One clip to cut, with everything it is cut from: a still frame moved by
 * a Camera Move (the Cover, a Read-Along's Page), or a Shot's generated
 * clip (SM19).
 */
export type ClipUnit = {
    /** `cover`, or the Page number: names the step and the stored clip. */
    id: "cover" | number;
    seconds: number;
} & (
    | { frameKey: string; narrationKey: string | null; move: CameraMove }
    | { clipKey: string; narrationKey: string }
);

/** How far a stitch has got, for whoever reports progress on it. */
export type StitchState = {
    /** The units whose clip is cut, the Cover's included. */
    clipped: ReadonlyArray<ClipUnit["id"]>;
    assembled: boolean;
    probed: boolean;
};

/**
 * The stitch saying no: the Guardian gets the render's reason, the log gets
 * what was actually wrong. Never retried — a missing frame or a silent mp4
 * is the same on the next attempt.
 */
export class RenderRejectedError extends GuardianFacingError {
    constructor(readonly detail: string) {
        super(RENDER_FAILURE_REASON, "film_render");
    }
}

export function renderRejected(detail: string): RenderRejectedError {
    return new RenderRejectedError(detail);
}

export type StitchInput = {
    /** In playing order: the Cover first, then each Page. */
    clips: readonly ClipUnit[];
    format: Format;
    /** The Ambience under the whole video, or none. Read only when needed. */
    ambience: () => Promise<Uint8Array | null>;
    /** Keeps one mp4 (a clip, or the whole) and returns its storage key. */
    keep: (purpose: string, bytes: Uint8Array) => Promise<string>;
    concurrency: number;
    /** Called after each unit of work, with how far the stitch has got. */
    onProgress: (message: string, state: StitchState) => Promise<unknown>;
};

export async function stitch(
    services: { storage: Storage; stitcher: Stitcher },
    step: StepRunner,
    input: StitchInput,
): Promise<{ storageKey: string; durationSeconds: number }> {
    const { storage, stitcher } = services;
    const { clips, format } = input;

    const clipped = new Set<ClipUnit["id"]>();
    let assembled = false;
    let probed = false;
    const report = (message: string) =>
        input.onProgress(message, {
            clipped: [...clipped],
            assembled,
            probed,
        });

    /** A stored object the stitch needs; missing is not retryable. */
    const read = async (key: string) => {
        const found = await storage.get("private", key as StorageKey);
        if (!found) throw renderRejected(`missing asset ${key}`);
        return found.body;
    };

    // One clip per step. The clip goes to storage and the step returns its
    // key: video does not cross a step boundary.
    const clipKeys = (await fanOut(
        step,
        [...clips],
        { concurrency: input.concurrency, stepId: (unit) => `clip-${unit.id}` },
        async (unit) => {
            const bytes =
                "clipKey" in unit
                    ? await stitcher.shot({
                          clip: await read(unit.clipKey),
                          scaleTo: FRAME_SIZE[format],
                          narration: await read(unit.narrationKey),
                          seconds: unit.seconds,
                      })
                    : await stitcher.clip({
                          frame: await read(unit.frameKey),
                          narration: unit.narrationKey
                              ? await read(unit.narrationKey)
                              : null,
                          move: unit.move,
                          seconds: unit.seconds,
                          format,
                      });
            const key = await input.keep(`clip-${unit.id}`, bytes);
            clipped.add(unit.id);
            await report(
                unit.id === "cover"
                    ? "clip cover"
                    : `clip ${unit.id} of ${clips.length - 1}`,
            );
            return key;
        },
    )) as string[];
    // Set again out here: on a replayed run the steps above answer from
    // memory without running their bodies, and progress must not go
    // backwards.
    clips.forEach((unit) => clipped.add(unit.id));

    const storageKey = (await step.run("assemble", async () => {
        const bytes = await stitcher.assemble({
            clips: await Promise.all(clipKeys.map(read)),
            ambience: await input.ambience(),
            format,
        });
        const key = await input.keep("film", bytes);
        assembled = true;
        await report("assemble");
        return key;
    })) as string;
    assembled = true;

    // The check before it is kept: an mp4 that is silent, or shorter or
    // longer than its clips add up to, is never delivered. Asking again gets
    // the same answer, so a rejection is not retried.
    const expected = filmSeconds(clips.map((unit) => unit.seconds));
    const { durationSeconds } = (await step.run("probe", async () => {
        const probe = await stitcher.probe(await read(storageKey));
        if (!probe.hasAudio) {
            throw renderRejected(`${storageKey} has no audio stream`);
        }
        if (
            Math.abs(probe.durationSeconds - expected) >
            DURATION_TOLERANCE_SECONDS
        ) {
            throw renderRejected(
                `${storageKey} runs ${probe.durationSeconds}s; expected ${expected.toFixed(2)}s`,
            );
        }
        probed = true;
        await report("probe");
        return { durationSeconds: probe.durationSeconds };
    })) as { durationSeconds: number };

    return { storageKey, durationSeconds };
}
