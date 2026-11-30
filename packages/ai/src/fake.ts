import type { Storage } from "@bramble/storage";
import type { z } from "zod";

import { estimateImageCost, estimateTextCost, DEFAULT_RATES } from "./cost";
import { AiError, type FailureKind } from "./retry";
import {
    resolveRegistry,
    type ModelRole,
    type RegistryOverrides,
} from "./roles";
import { seedOf, synthesise } from "./synthesise";
import type {
    Ai,
    CallContext,
    GenerateImageInput,
    GenerateImageResult,
    GenerateTextInput,
    GenerateTextResult,
    ModelCallRecord,
    ModelCallSink,
    TextStreamEvent,
} from "./types";

export type FakeTextCall = {
    role: string;
    prompt: string;
    system?: string;
    requestId: string;
};

export type FakeImageCall = {
    role: string;
    prompt: string;
    requestId: string;
    referenceImageUrls?: string[];
};

export type FakeAiOptions = {
    modelOverrides?: RegistryOverrides;
    onCall?: ModelCallSink;
    storage: Storage;
};

export type FakeAi = Ai & {
    readonly textCalls: readonly FakeTextCall[];
    readonly imageCalls: readonly FakeImageCall[];
    /** Every record the fake emitted, mirroring the real cost accounting. */
    readonly records: readonly ModelCallRecord[];
    /**
     * Pins the next text result whose prompt contains `match`. `times` pins
     * that many consecutive matches, for a caller that regenerates — a page
     * the Reading Level keeps rejecting, say — where a one-shot stub would
     * silently hand the retry a synthesised value instead.
     */
    stubText(match: string, value: unknown, options?: { times?: number }): void;
    /** Makes the next matching call fail with a given failure kind. */
    failNext(match: string, kind: FailureKind, message?: string): void;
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
 */
export function createFakeAi(options: FakeAiOptions): FakeAi {
    const registry = resolveRegistry(options.modelOverrides);
    const onCall = options.onCall ?? (() => {});

    const textCalls: FakeTextCall[] = [];
    const imageCalls: FakeImageCall[] = [];
    const records: ModelCallRecord[] = [];
    const stubs = new Map<string, { value: unknown; remaining: number }>();
    const failures = new Map<string, { kind: FailureKind; message?: string }>();

    function takeFailure(prompt: string): void {
        for (const [match, failure] of failures) {
            if (prompt.includes(match)) {
                failures.delete(match);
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

    return {
        get textCalls() {
            return textCalls;
        },
        get imageCalls() {
            return imageCalls;
        },
        get records() {
            return records;
        },

        stubText(match: string, value: unknown, options?: { times?: number }) {
            stubs.set(match, { value, remaining: options?.times ?? 1 });
        },

        failNext(match: string, kind: FailureKind, message?: string) {
            failures.set(match, { kind, message });
        },

        reset() {
            textCalls.length = 0;
            imageCalls.length = 0;
            records.length = 0;
            stubs.clear();
            failures.clear();
        },

        resolve(role: ModelRole): string {
            return role.startsWith("text.")
                ? registry.text[role as keyof typeof registry.text].model
                : registry.image[role as keyof typeof registry.image].model;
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
                    throw new AiError(
                        "invalid_request",
                        `fake ai: stubbed value does not satisfy the supplied schema: ${JSON.stringify(parsed.error.issues)}`,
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
                imageCalls.push({
                    role: input.role,
                    prompt: input.prompt,
                    requestId: context.requestId,
                    referenceImageUrls: input.referenceImageUrls,
                });

                const resolvedModel = registry.image[input.role].model;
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
