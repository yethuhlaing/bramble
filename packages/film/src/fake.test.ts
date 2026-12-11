import { describe, expect, it } from "vitest";

import { createFakeStitcher } from "./testing";

const frame = new Uint8Array([137, 80, 78, 71]);

describe("Fake stitcher (FM2)", () => {
    it("records every clip and assemble call, in order", async () => {
        const stitcher = createFakeStitcher();
        const cover = await stitcher.clip({
            frame,
            move: { kind: "push_in", speed: 0.04 },
            seconds: 3,
            format: "portrait",
        });
        const page = await stitcher.clip({
            frame,
            narration: new Uint8Array([1, 2, 3]),
            move: { kind: "settle", speed: 0.04 },
            seconds: 5.5,
            format: "portrait",
        });
        await stitcher.assemble({ clips: [cover, page], format: "portrait" });

        expect(stitcher.calls.clips.map((c) => c.seconds)).toEqual([3, 5.5]);
        expect(stitcher.calls.clips.map((c) => c.move.kind)).toEqual([
            "push_in",
            "settle",
        ]);
        expect(stitcher.calls.clips[1]?.narration).toEqual(
            new Uint8Array([1, 2, 3]),
        );
        expect(stitcher.calls.assembles).toHaveLength(1);
        expect(stitcher.calls.assembles[0]?.clips).toHaveLength(2);
        expect(stitcher.calls.assembles[0]?.ambience).toBeUndefined();
    });

    it("returns deterministic placeholder bytes", async () => {
        const a = createFakeStitcher();
        const b = createFakeStitcher();
        const request = {
            frame,
            move: { kind: "drift_left" as const, speed: 0.08 },
            seconds: 4,
            format: "square" as const,
        };
        const clipA = await a.clip(request);
        const clipB = await b.clip(request);
        expect(clipA).toEqual(clipB);
        expect(clipA.length).toBeGreaterThan(0);
        expect(await a.assemble({ clips: [clipA], format: "square" })).toEqual(
            await b.assemble({ clips: [clipB], format: "square" }),
        );
    });

    it("probe reports the clips' seconds less a crossfade per join, and an audio stream", async () => {
        const stitcher = createFakeStitcher();
        const clips = await Promise.all(
            [3, 4, 6.2].map((seconds) =>
                stitcher.clip({
                    frame,
                    move: { kind: "settle", speed: 0.04 },
                    seconds,
                    format: "landscape",
                }),
            ),
        );
        const film = await stitcher.assemble({
            clips,
            format: "landscape",
            ambience: new Uint8Array([9]),
        });
        // 3 + 4 + 6.2, with two 0.6 s overlaps, as the real assemble cuts it.
        expect(await stitcher.probe(film)).toEqual({
            durationSeconds: 12,
            hasAudio: true,
        });
        expect(await stitcher.probe(clips[0]!)).toEqual({
            durationSeconds: 3,
            hasAudio: true,
        });
    });

    it("can be told the output has no audio, or to answer a probe with something wrong", async () => {
        const silent = createFakeStitcher({ hasAudio: false });
        const clip = await silent.clip({
            frame,
            move: { kind: "settle", speed: 0.04 },
            seconds: 4,
            format: "square",
        });
        expect((await silent.probe(clip)).hasAudio).toBe(false);

        const broken = createFakeStitcher();
        broken.forceProbe({ durationSeconds: 0.5 });
        expect(await broken.probe(clip)).toEqual({
            durationSeconds: 0.5,
            hasAudio: true,
        });
        broken.forceProbe(null);
        expect(await broken.probe(clip)).toEqual({
            durationSeconds: 4,
            hasAudio: true,
        });
    });

    it("rejects a probe of bytes it did not make", async () => {
        const stitcher = createFakeStitcher();
        await expect(stitcher.probe(new Uint8Array([1, 2, 3]))).rejects.toThrow(
            /not a fake clip/,
        );
    });

    it("reset forgets the calls", async () => {
        const stitcher = createFakeStitcher();
        await stitcher.clip({
            frame,
            move: { kind: "settle", speed: 0.04 },
            seconds: 4,
            format: "square",
        });
        stitcher.reset();
        expect(stitcher.calls.clips).toHaveLength(0);
    });
});
