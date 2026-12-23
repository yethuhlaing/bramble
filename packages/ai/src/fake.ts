import type { Storage } from "@bramble/storage";
import type { z } from "zod";

import {
    estimateImageCost,
    estimateSpeechCost,
    estimateTextCost,
    estimateVideoCost,
    DEFAULT_RATES,
} from "./cost";
import { AiError, AiParseError, type FailureKind } from "./retry";
import {
    resolveRegistry,
    type ModelRole,
    type RegistryOverrides,
    type VideoResolution,
} from "./roles";
import { seedOf, synthesise } from "./synthesise";
import type {
    Ai,
    CallContext,
    GenerateImageInput,
    GenerateImageResult,
    GenerateTextInput,
    GenerateTextResult,
    GenerateVideoInput,
    GenerateVideoResult,
    ImageSize,
    ModelCallRecord,
    ModelCallSink,
    SpeakInput,
    SpeakResult,
    TextStreamEvent,
} from "./types";
import { assertSupportedClip, boundVideoModel } from "./video-input";

export type FakeTextCall = {
    role: string;
    prompt: string;
    system?: string;
    requestId: string;
};

export type FakeImageCall = {
    role: string;
    /** The model the role resolved to: what the real client would call. */
    model: string;
    prompt: string;
    requestId: string;
    size?: ImageSize;
    referenceImageUrls?: string[];
};

export type FakeSpeechCall = {
    role: string;
    voice: string;
    text: string;
    requestId: string;
};

export type FakeVideoCall = {
    role: string;
    /** The model the role resolved to: what the real client would call. */
    model: string;
    startImageUrl: string;
    motionNote: string;
    seconds: number;
    resolution: VideoResolution;
    /** The destination's purpose: how a test names one Shot's clip. */
    purpose: string;
    requestId: string;
};

export type FakeAiOptions = {
    modelOverrides?: RegistryOverrides;
    onCall?: ModelCallSink;
    storage: Storage;
};

export type FakeAi = Ai & {
    readonly textCalls: readonly FakeTextCall[];
    readonly imageCalls: readonly FakeImageCall[];
    readonly speechCalls: readonly FakeSpeechCall[];
    /** Every clip asked for that passed validation, refused and failed ones included. */
    readonly videoCalls: readonly FakeVideoCall[];
    /** Every record the fake emitted, mirroring the real cost accounting. */
    readonly records: readonly ModelCallRecord[];
    /**
     * Pins the next text result whose prompt contains `match`. `times` pins
     * that many consecutive matches, for a caller that regenerates — a page
     * the Reading Level keeps rejecting, say — where a one-shot stub would
     * silently hand the retry a synthesised value instead.
     */
    stubText(match: string, value: unknown, options?: { times?: number }): void;
    /**
     * Pins the next speech result whose text contains `match`, for a test
     * that cares about a Page's exact duration or bytes. Unstubbed calls get
     * deterministic bytes and a duration that grows with the text.
     */
    stubSpeech(
        match: string,
        result: { bytes: Uint8Array; durationSeconds: number },
        options?: { times?: number },
    ): void;
    /**
     * Makes the next matching call fail with a given failure kind. One
     * registry serves text, image and speech: the match is against the
     * prompt or the spoken text, whichever the call carries.
     */
    failNext(match: string, kind: FailureKind, message?: string): void;
    /**
     * Makes the next speech call whose text contains `match` fail, and no
     * other call. A Page's words are in its moderation prompt long before
     * they are spoken, so `failNext` on them would stop the writer; this
     * reaches the reader alone.
     */
    failNextSpeech(match: string, kind: FailureKind, message?: string): void;
    /**
     * Makes clips matching `match` be refused by moderation
     * (`content_refusal`). The match is against the destination's purpose,
     * the Motion Note and the start image URL, so a test can name a Shot by
     * its clip's purpose. `times` defaults to once; pass
     * `Number.POSITIVE_INFINITY` for always.
     */
    refuseVideo(match: string, options?: { times?: number }): void;
    /**
     * Makes clips matching `match` fail, after the role's own retries, with
     * `kind` (a server error unless told otherwise). Matched as
     * `refuseVideo` is.
     */
    failVideo(
        match: string,
        options?: { times?: number; kind?: FailureKind },
    ): void;
    reset(): void;
};

/**
 * In-memory `Ai`. Text output is synthesised from the caller's own schema and
 * seeded by the prompt, so it is deterministic and schema-valid without a
 * stub per shape; `stubText` pins an exact value where a test cares.
 *
 * Image output is deterministic bytes keyed by the prompt, written to the
 * supplied `Storage` exactly as the real implementation does — so a test sees
 * a real storage key, and the "never return a provider URL" rule is exercised
 * rather than assumed.
 *
 * Video output is deterministic bytes keyed by the still, the Motion Note
 * and the length, written to the private bucket as the real client does.
 * A clip can be refused or failed by name, once or always, so a Shot that
 * will not animate is a one-line setup.
 *
 * Speech output is deterministic bytes keyed by the text, returned to the
 * caller as the real implementation does, with a duration that is a stable
 * function of the text's length — so a Film's timing is reproducible without
 * a stub per Page.
 */
export function createFakeAi(options: FakeAiOptions): FakeAi {
    const registry = resolveRegistry(options.modelOverrides);
    const onCall = options.onCall ?? (() => {});

    const textCalls: FakeTextCall[] = [];
    const imageCalls: FakeImageCall[] = [];
    const speechCalls: FakeSpeechCall[] = [];
    const videoCalls: FakeVideoCall[] = [];
    const records: ModelCallRecord[] = [];
    const stubs = new Map<string, { value: unknown; remaining: number }>();
    // Kept apart from text stubs so a match key never serves both.
    const speechStubs = new Map<
        string,
        { bytes: Uint8Array; durationSeconds: number; remaining: number }
    >();
    const failures = new Map<string, { kind: FailureKind; message?: string }>();
    const speechFailures = new Map<
        string,
        { kind: FailureKind; message?: string }
    >();

    /** Refusals and failures for clips, each with its remaining count. */
    const videoOutcomes = new Map<
        string,
        { kind: FailureKind; message: string; remaining: number }
    >();

    function takeVideoOutcome(subject: string): void {
        for (const [match, outcome] of videoOutcomes) {
            if (!subject.includes(match)) continue;
            outcome.remaining -= 1;
            if (outcome.remaining <= 0) videoOutcomes.delete(match);
            throw new AiError(outcome.kind, outcome.message);
        }
    }

    function takeFailure(
        prompt: string,
        from: Map<string, { kind: FailureKind; message?: string }> = failures,
    ): void {
        for (const [match, failure] of from) {
            if (prompt.includes(match)) {
                from.delete(match);
                throw new AiError(
                    failure.kind,
                    failure.message ?? `fake ai: ${failure.kind}`,
                );
            }
        }
    }

    function takeStub(prompt: string): { found: boolean; value: unknown } {
        for (const [match, stub] of stubs) {
            if (prompt.includes(match)) {
                stub.remaining -= 1;
                if (stub.remaining <= 0) stubs.delete(match);
                return { found: true, value: stub.value };
            }
        }
        return { found: false, value: undefined };
    }

    function takeSpeechStub(
        text: string,
    ): { bytes: Uint8Array; durationSeconds: number } | null {
        for (const [match, stub] of speechStubs) {
            if (text.includes(match)) {
                stub.remaining -= 1;
                if (stub.remaining <= 0) speechStubs.delete(match);
                return {
                    bytes: stub.bytes,
                    durationSeconds: stub.durationSeconds,
                };
            }
        }
        return null;
    }

    function record(entry: ModelCallRecord): ModelCallRecord {
        records.push(entry);
        onCall(entry);
        return entry;
    }

    /** Deterministic PNG-ish bytes. Content differs per prompt, so keys do too. */
    function imageBytes(prompt: string): Uint8Array {
        const seed = seedOf(prompt);
        const header = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
        const body = Array.from(
            { length: 56 },
            (_, index) => Math.imul(seed + index, 0x01000193) & 0xff,
        );
        return new Uint8Array([...header, ...body]);
    }

    /**
     * Deterministic MP3-ish bytes: a sync word, then seeded noise. Not a
     * playable file; a test asserts on length and identity, not on sound.
     */
    function speechBytes(text: string): Uint8Array {
        const seed = seedOf(text);
        const body = Array.from(
            { length: 16 + text.length },
            (_, index) => Math.imul(seed + index, 0x01000193) & 0xff,
        );
        return new Uint8Array([0xff, 0xfb, 0x90, 0x00, ...body]);
    }

    /**
     * Deterministic MP4-ish bytes: an `ftyp` box header, then seeded noise.
     * Not playable; a test asserts on identity, not on picture.
     */
    function videoBytes(input: GenerateVideoInput): Uint8Array {
        const seed = seedOf(
            `${input.startImageUrl}\n${input.motionNote}\n${input.seconds}`,
        );
        const body = Array.from(
            { length: 48 },
            (_, index) => Math.imul(seed + index, 0x01000193) & 0xff,
        );
        return new Uint8Array([
            0x00,
            0x00,
            0x00,
            0x18,
            0x66,
            0x74,
            0x79,
            0x70,
            ...body,
        ]);
    }

    /** About fifteen characters a second: an unhurried read-aloud pace. */
    function speechDuration(text: string): number {
        return Math.max(0.5, text.length / 15);
    }

    return {
        get textCalls() {
            return textCalls;
        },
        get imageCalls() {
            return imageCalls;
        },
        get speechCalls() {
            return speechCalls;
        },
        get videoCalls() {
            return videoCalls;
        },
        get records() {
            return records;
        },

        stubText(match: string, value: unknown, options?: { times?: number }) {
            stubs.set(match, { value, remaining: options?.times ?? 1 });
        },

        stubSpeech(
            match: string,
            result: { bytes: Uint8Array; durationSeconds: number },
            options?: { times?: number },
        ) {
            speechStubs.set(match, {
                ...result,
                remaining: options?.times ?? 1,
            });
        },

        failNext(match: string, kind: FailureKind, message?: string) {
            failures.set(match, { kind, message });
        },

        failNextSpeech(match: string, kind: FailureKind, message?: string) {
            speechFailures.set(match, { kind, message });
        },

        refuseVideo(match: string, options?: { times?: number }) {
            videoOutcomes.set(match, {
                kind: "content_refusal",
                message: "fake ai: the clip was flagged by moderation",
                remaining: options?.times ?? 1,
            });
        },

        failVideo(
            match: string,
            options?: { times?: number; kind?: FailureKind },
        ) {
            const kind = options?.kind ?? "server_error";
            videoOutcomes.set(match, {
                kind,
                message: `fake ai: ${kind}`,
                remaining: options?.times ?? 1,
            });
        },

        reset() {
            textCalls.length = 0;
            videoCalls.length = 0;
            videoOutcomes.clear();
            imageCalls.length = 0;
            speechCalls.length = 0;
            records.length = 0;
            stubs.clear();
            speechStubs.clear();
            failures.clear();
            speechFailures.clear();
        },

        resolve(role: ModelRole): string {
            if (role.startsWith("text."))
                return registry.text[role as keyof typeof registry.text].model;
            if (role.startsWith("image."))
                return registry.image[role as keyof typeof registry.image]
                    .model;
            if (role.startsWith("video."))
                return registry.video[role as keyof typeof registry.video]
                    .model;
            return registry.speech[role as keyof typeof registry.speech].model;
        },

        async speak(
            input: SpeakInput,
            context: CallContext,
        ): Promise<SpeakResult> {
            speechCalls.push({
                role: input.role,
                voice: input.voice,
                text: input.text,
                requestId: context.requestId,
            });

            const resolvedModel = registry.speech[input.role].model;

            try {
                takeFailure(input.text);
                takeFailure(input.text, speechFailures);
            } catch (error) {
                record({
                    requestId: context.requestId,
                    role: input.role,
                    resolvedModel,
                    latencyMs: 0,
                    inputTokens: null,
                    outputTokens: null,
                    imageCount: null,
                    characterCount: input.text.length,
                    videoSeconds: null,
                    estimatedCostUsd: 0,
                    attempts: 1,
                    outcome: "error",
                    failureKind: (error as AiError).kind,
                });
                throw error;
            }

            const stub = takeSpeechStub(input.text);
            const bytes = stub?.bytes ?? speechBytes(input.text);
            const durationSeconds =
                stub?.durationSeconds ?? speechDuration(input.text);

            return {
                bytes,
                durationSeconds,
                mimeType: "audio/mpeg",
                record: record({
                    requestId: context.requestId,
                    role: input.role,
                    resolvedModel,
                    latencyMs: 1,
                    inputTokens: null,
                    outputTokens: null,
                    imageCount: null,
                    characterCount: input.text.length,
                    videoSeconds: null,
                    estimatedCostUsd: estimateSpeechCost(
                        input.role,
                        { characters: input.text.length },
                        DEFAULT_RATES,
                    ),
                    attempts: 1,
                    outcome: "ok",
                }),
            };
        },

        video: {
            bound: (role) => boundVideoModel(registry, role),

            async generate(
                input: GenerateVideoInput,
                context: CallContext,
            ): Promise<GenerateVideoResult> {
                // Validated as the real client validates: a clip it would
                // refuse before any request is never recorded as a call.
                const bound = boundVideoModel(registry, input.role);
                assertSupportedClip(bound, input);
                videoCalls.push({
                    role: input.role,
                    model: bound.model,
                    startImageUrl: input.startImageUrl,
                    motionNote: input.motionNote,
                    seconds: input.seconds,
                    resolution: input.resolution,
                    purpose: input.destination.purpose,
                    requestId: context.requestId,
                });
                const base = {
                    requestId: context.requestId,
                    role: input.role,
                    resolvedModel: bound.model,
                    inputTokens: null,
                    outputTokens: null,
                    imageCount: null,
                    characterCount: null,
                    videoSeconds: input.seconds,
                    attempts: 1,
                };

                try {
                    takeVideoOutcome(
                        `${input.destination.purpose}\n${input.motionNote}\n${input.startImageUrl}`,
                    );
                } catch (error) {
                    record({
                        ...base,
                        latencyMs: 0,
                        estimatedCostUsd: 0,
                        outcome: "error",
                        failureKind: (error as AiError).kind,
                    });
                    throw error;
                }

                const put = await options.storage.put(
                    "private",
                    input.destination,
                    "mp4",
                    videoBytes(input),
                    { contentType: "video/mp4" },
                );
                return {
                    key: put.key,
                    bucket: "private",
                    contentType: "video/mp4",
                    seconds: input.seconds,
                    record: record({
                        ...base,
                        latencyMs: 1,
                        estimatedCostUsd: estimateVideoCost(
                            input.role,
                            {
                                seconds: input.seconds,
                                model: bound.model,
                                resolution: input.resolution,
                            },
                            DEFAULT_RATES,
                        ),
                        outcome: "ok",
                    }),
                };
            },
        },

        text: {
            async generate<Schema extends z.ZodType>(
                input: GenerateTextInput<Schema>,
                context: CallContext,
            ): Promise<GenerateTextResult<z.infer<Schema>>> {
                textCalls.push({
                    role: input.role,
                    prompt: input.prompt,
                    system: input.system,
                    requestId: context.requestId,
                });

                const resolvedModel = registry.text[input.role].model;

                try {
                    takeFailure(input.prompt);
                } catch (error) {
                    record({
                        requestId: context.requestId,
                        role: input.role,
                        resolvedModel,
                        latencyMs: 0,
                        inputTokens: null,
                        outputTokens: null,
                        imageCount: null,
                        characterCount: null,
                        videoSeconds: null,
                        estimatedCostUsd: 0,
                        attempts: 1,
                        outcome: "error",
                        failureKind: (error as AiError).kind,
                    });
                    throw error;
                }

                const stub = takeStub(input.prompt);
                const raw = stub.found
                    ? stub.value
                    : synthesise(input.schema, `${input.role}:${input.prompt}`);

                const parsed = input.schema.safeParse(raw);
                if (!parsed.success) {
                    // The real client's error, raw value included, so a
                    // caller that reads what the model did return can be
                    // tested against the fake.
                    throw new AiParseError(
                        `fake ai: stubbed value does not satisfy the supplied schema: ${JSON.stringify(parsed.error.issues)}`,
                        raw,
                        parsed.error,
                    );
                }

                // Token counts are a stable function of the text, so cost assertions
                // are reproducible.
                const inputTokens = Math.ceil(
                    (input.prompt.length + (input.system?.length ?? 0)) / 4,
                );
                const outputTokens = Math.ceil(
                    JSON.stringify(parsed.data).length / 4,
                );

                return {
                    value: parsed.data as z.infer<Schema>,
                    record: record({
                        requestId: context.requestId,
                        role: input.role,
                        resolvedModel,
                        latencyMs: 1,
                        inputTokens,
                        outputTokens,
                        imageCount: null,
                        characterCount: null,
                        videoSeconds: null,
                        estimatedCostUsd: estimateTextCost(
                            input.role,
                            { inputTokens, outputTokens },
                            DEFAULT_RATES,
                        ),
                        attempts: 1,
                        outcome: "ok",
                    }),
                };
            },

            /**
             * The streamed call, faked as one chunk.
             *
             * It goes through `generate`, so every stub, failure and cost
             * assertion a test already writes applies unchanged, and the
             * only difference a caller can observe is the shape: one
             * `partial` carrying the whole value, then the `final`. A fake
             * that dribbled the object out token by token would be testing
             * the fake.
             */
            async *stream<Schema extends z.ZodType>(
                input: GenerateTextInput<Schema>,
                context: CallContext,
            ): AsyncGenerator<TextStreamEvent<z.infer<Schema>>> {
                const { value, record: emitted } = await this.generate(
                    input,
                    context,
                );
                yield { type: "partial", value };
                yield { type: "final", value, record: emitted };
            },
        },

        image: {
            async generate(
                input: GenerateImageInput,
                context: CallContext,
            ): Promise<GenerateImageResult> {
                const resolvedModel = registry.image[input.role].model;
                imageCalls.push({
                    role: input.role,
                    model: resolvedModel,
                    prompt: input.prompt,
                    requestId: context.requestId,
                    size: input.size,
                    referenceImageUrls: input.referenceImageUrls,
                });
                const bucket = input.bucket ?? "public";

                try {
                    takeFailure(input.prompt);
                } catch (error) {
                    record({
                        requestId: context.requestId,
                        role: input.role,
                        resolvedModel,
                        latencyMs: 0,
                        inputTokens: null,
                        outputTokens: null,
                        imageCount: null,
                        characterCount: null,
                        videoSeconds: null,
                        estimatedCostUsd: 0,
                        attempts: 1,
                        outcome: "error",
                        failureKind: (error as AiError).kind,
                    });
                    throw error;
                }

                const put = await options.storage.put(
                    bucket,
                    input.destination,
                    "png",
                    imageBytes(input.prompt),
                    { contentType: "image/png" },
                );

                const size = input.size ?? null;

                return {
                    key: put.key,
                    bucket,
                    publicUrl: put.publicUrl,
                    contentType: "image/png",
                    size,
                    record: record({
                        requestId: context.requestId,
                        role: input.role,
                        resolvedModel,
                        latencyMs: 1,
                        inputTokens: null,
                        outputTokens: null,
                        imageCount: 1,
                        characterCount: null,
                        videoSeconds: null,
                        estimatedCostUsd: estimateImageCost(
                            input.role,
                            {
                                imageCount: 1,
                                megapixelsEach: size
                                    ? (size.width * size.height) / 1_000_000
                                    : undefined,
                            },
                            DEFAULT_RATES,
                        ),
                        attempts: 1,
                        outcome: "ok",
                    }),
                };
            },
        },
    };
}
