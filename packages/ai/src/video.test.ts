import { createFakeStorage, parseStorageKey } from "@bramble/storage";
import { describe, expect, it, vi } from "vitest";

import { VIDEO_MODELS, videoModel } from "./catalog";
import { DEFAULT_RATES, estimateVideoCost } from "./cost";
import { createFakeAi } from "./fake";
import { AiError, isRefusal } from "./retry";
import { DEFAULT_REGISTRY, resolveRegistry } from "./roles";
import type { GenerateVideoInput } from "./types";
import { createVideoAi, type FalQueue } from "./video";
import { falVideoInput } from "./video-input";

const bound = DEFAULT_REGISTRY.video["video.motion"];
const boundEntry = videoModel(bound.model)!;
const seconds = boundEntry.lengths[0]!;

function clip(overrides: Partial<GenerateVideoInput> = {}): GenerateVideoInput {
    return {
        role: "video.motion",
        startImageUrl: "https://signed.example/shot-1.png",
        motionNote: "Mia waves slowly; the camera stays still.",
        seconds,
        resolution: bound.resolution,
        destination: {
            entityType: "film",
            tenantId: "child-1",
            entityId: "story-1",
            purpose: "shot-1-clip",
        },
        ...overrides,
    };
}

async function rejection(promise: Promise<unknown>): Promise<AiError> {
    try {
        await promise;
    } catch (error) {
        return error as AiError;
    }
    throw new Error("expected a rejection");
}

describe("the bound video model", () => {
    it("is listed in the catalogue at a resolution it offers", () => {
        expect(boundEntry).not.toBeNull();
        expect(boundEntry.resolutions).toContain(bound.resolution);
    });

    it("is rebound by naming another catalogue id", () => {
        const other = VIDEO_MODELS.find(
            (entry) =>
                entry.id !== bound.model &&
                entry.resolutions.includes(bound.resolution),
        )!;
        const ai = createFakeAi({
            storage: createFakeStorage(),
            modelOverrides: { "video.motion": other.id },
        });

        expect(ai.resolve("video.motion")).toBe(other.id);
        expect(ai.video.bound("video.motion")).toEqual({
            model: other.id,
            resolution: bound.resolution,
            lengths: other.lengths,
            resolutions: other.resolutions,
        });
    });

    it("refuses a model missing from the catalogue", () => {
        const ai = createFakeAi({
            storage: createFakeStorage(),
            modelOverrides: { "video.motion": "fal-ai/not-a-video-model" },
        });
        expect(() => ai.video.bound("video.motion")).toThrow(AiError);
    });
});

describe("video cost", () => {
    it("is the clip's length times the bound model's catalogue price", () => {
        const perSecond = boundEntry.price.usdByResolution[bound.resolution]!;
        expect(
            estimateVideoCost("video.motion", {
                seconds: 10,
                model: bound.model,
                resolution: bound.resolution,
            }),
        ).toBeCloseTo(10 * perSecond);
    });

    it("falls back to the role's rate for a model not in the catalogue", () => {
        expect(
            estimateVideoCost("video.motion", {
                seconds: 6,
                model: "fal-ai/unlisted",
                resolution: "480p",
            }),
        ).toBeCloseTo(6 * DEFAULT_RATES.video["video.motion"].usd);
    });
});

describe("fake video", () => {
    it("stores deterministic bytes in the private bucket and records what it was given", async () => {
        const storage = createFakeStorage();
        const ai = createFakeAi({ storage });

        const first = await ai.video.generate(clip(), { requestId: "req-1" });
        const again = await ai.video.generate(clip(), { requestId: "req-1" });

        expect(first.bucket).toBe("private");
        expect(first.seconds).toBe(seconds);
        expect(first.key).toBe(again.key);
        expect(parseStorageKey(first.key)).toMatchObject({
            entityType: "film",
            purpose: "shot-1-clip",
            extension: "mp4",
        });
        expect(await storage.get("private", first.key)).not.toBeNull();
        expect(ai.videoCalls[0]).toEqual({
            role: "video.motion",
            model: bound.model,
            startImageUrl: "https://signed.example/shot-1.png",
            motionNote: "Mia waves slowly; the camera stays still.",
            seconds,
            resolution: bound.resolution,
            purpose: "shot-1-clip",
            requestId: "req-1",
        });
        expect(first.record).toMatchObject({
            role: "video.motion",
            resolvedModel: bound.model,
            videoSeconds: seconds,
            outcome: "ok",
        });
    });

    it("gives different bytes for a different Motion Note", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        const a = await ai.video.generate(clip(), { requestId: "r" });
        const b = await ai.video.generate(clip({ motionNote: "Mia nods." }), {
            requestId: "r",
        });
        expect(a.key).not.toBe(b.key);
    });

    it("tells a refusal from a failure", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        ai.refuseVideo("shot-2-clip");
        ai.failVideo("shot-3-clip");

        const refused = await rejection(
            ai.video.generate(
                clip({
                    destination: {
                        ...clip().destination,
                        purpose: "shot-2-clip",
                    },
                }),
                { requestId: "r" },
            ),
        );
        const failed = await rejection(
            ai.video.generate(
                clip({
                    destination: {
                        ...clip().destination,
                        purpose: "shot-3-clip",
                    },
                }),
                { requestId: "r" },
            ),
        );

        expect(isRefusal(refused)).toBe(true);
        expect(refused.kind).toBe("content_refusal");
        expect(isRefusal(failed)).toBe(false);
        expect(failed.kind).toBe("server_error");
        expect(ai.records.map((r) => r.outcome)).toEqual(["error", "error"]);
    });

    it("refuses once by default, and always when told", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        ai.refuseVideo("shot-1-clip");
        await expect(
            ai.video.generate(clip(), { requestId: "r" }),
        ).rejects.toThrow(AiError);
        await expect(
            ai.video.generate(clip(), { requestId: "r" }),
        ).resolves.toMatchObject({ bucket: "private" });

        ai.failVideo("shot-1-clip", {
            times: Number.POSITIVE_INFINITY,
            kind: "timeout",
        });
        for (let i = 0; i < 3; i += 1) {
            const error = await rejection(
                ai.video.generate(clip(), { requestId: "r" }),
            );
            expect(error.kind).toBe("timeout");
        }
    });

    it("rejects an unsupported length or resolution before any call", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        const unsupportedLength = Math.max(...boundEntry.lengths) + 1;

        const tooLong = await rejection(
            ai.video.generate(clip({ seconds: unsupportedLength }), {
                requestId: "r",
            }),
        );
        const wrongSize = await rejection(
            ai.video.generate(clip({ resolution: "1080p" }), {
                requestId: "r",
            }),
        );

        expect(tooLong.kind).toBe("invalid_request");
        expect(wrongSize.kind).toBe("invalid_request");
        expect(ai.videoCalls).toEqual([]);
        expect(ai.records).toEqual([]);
    });

    it("forgets calls and outcomes on reset", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        await ai.video.generate(clip(), { requestId: "r" });
        ai.refuseVideo("shot-1-clip");
        ai.reset();

        expect(ai.videoCalls).toEqual([]);
        await expect(
            ai.video.generate(clip(), { requestId: "r" }),
        ).resolves.toMatchObject({ bucket: "private" });
    });
});

describe("falVideoInput", () => {
    it("sends the still, the Motion Note as the only prompt, a length and a resolution", () => {
        expect(
            falVideoInput("minimax/h3-max-turbo/image-to-video", clip()),
        ).toEqual({
            image_url: "https://signed.example/shot-1.png",
            prompt: "Mia waves slowly; the camera stays still.",
            duration: String(seconds),
            resolution: "480P",
        });
    });

    it("switches off the soundtrack where the endpoint makes one", () => {
        const withAudio = VIDEO_MODELS.find((entry) => entry.takesAudioSwitch)!;
        expect(
            falVideoInput(
                withAudio.id,
                clip({ resolution: withAudio.resolutions[0]! }),
            ),
        ).toMatchObject({
            generate_audio: false,
            resolution: withAudio.resolutions[0],
        });
    });
});

describe("real video through fal's queue (stubbed)", () => {
    function stubbedQueue(
        overrides: Partial<Record<keyof FalQueue, unknown>> = {},
    ) {
        const calls: string[] = [];
        let polls = 0;
        const queue = {
            submit: vi.fn(async () => {
                calls.push("submit");
                return { request_id: "fal-req-1" };
            }),
            status: vi.fn(async () => {
                calls.push("status");
                polls += 1;
                return { status: polls < 2 ? "IN_PROGRESS" : "COMPLETED" };
            }),
            result: vi.fn(async () => {
                calls.push("result");
                return {
                    data: {
                        video: {
                            url: "https://fal.media/clip.mp4",
                            content_type: "video/mp4",
                        },
                    },
                    requestId: "fal-req-1",
                };
            }),
            cancel: vi.fn(async () => undefined),
            ...overrides,
        } as unknown as FalQueue;
        return { queue, calls };
    }

    function realVideo(queue: FalQueue, fetched = new Uint8Array([1, 2, 3])) {
        const storage = createFakeStorage();
        const onCall = vi.fn();
        const video = createVideoAi({
            config: {
                GOOGLE_GENERATIVE_AI_API_KEY: "",
                FAL_KEY: "test",
                ELEVENLABS_API_KEY: "",
            },
            registry: resolveRegistry(),
            rates: DEFAULT_RATES,
            retry: { maxAttempts: 2, baseDelayMs: 0, maxDelayMs: 0 },
            storage,
            onCall,
            queue,
            hooks: { sleep: async () => {} },
            fetch: vi.fn(
                async () =>
                    new Response(fetched, {
                        headers: { "content-type": "video/mp4" },
                    }),
            ) as unknown as typeof fetch,
        });
        return { video, storage, onCall };
    }

    it("submits, polls to completion, reads the result and stores the clip", async () => {
        const { queue, calls } = stubbedQueue();
        const { video, storage, onCall } = realVideo(queue);

        const result = await video.generate(clip(), { requestId: "req-1" });

        expect(calls).toEqual(["submit", "status", "status", "result"]);
        expect(queue.submit).toHaveBeenCalledWith(
            bound.model,
            expect.objectContaining({
                input: falVideoInput(bound.model, clip()),
            }),
        );
        expect((await storage.get("private", result.key))?.body).toEqual(
            new Uint8Array([1, 2, 3]),
        );
        expect(onCall).toHaveBeenCalledWith(
            expect.objectContaining({
                outcome: "ok",
                videoSeconds: seconds,
                estimatedCostUsd: estimateVideoCost("video.motion", {
                    seconds,
                    model: bound.model,
                    resolution: bound.resolution,
                }),
            }),
        );
    });

    it("surfaces a moderation refusal as a refusal, without retrying it", async () => {
        const refusal = Object.assign(new Error("Unprocessable Entity"), {
            status: 422,
            body: { detail: "The image was flagged by the content checker" },
        });
        const { queue } = stubbedQueue({
            result: vi.fn(async () => {
                throw refusal;
            }),
        });
        const { video } = realVideo(queue);

        const error = await rejection(
            video.generate(clip(), { requestId: "req-1" }),
        );

        expect(isRefusal(error)).toBe(true);
        expect(error.message).toContain("fal request fal-req-1");
        expect(queue.submit).toHaveBeenCalledTimes(1);
    });

    it("makes no request for an unsupported length", async () => {
        const { queue } = stubbedQueue();
        const { video, onCall } = realVideo(queue);

        await expect(
            video.generate(clip({ seconds: 7.5 }), { requestId: "r" }),
        ).rejects.toThrow(AiError);
        expect(queue.submit).not.toHaveBeenCalled();
        expect(onCall).not.toHaveBeenCalled();
    });
});
