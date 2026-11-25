import { createFalClient, type FalClient } from "@fal-ai/client";
import type { Storage } from "@bramble/storage";

import type { AiConfig } from "./config";
import { estimateImageCost, type RateTable } from "./cost";
import {
    AiError,
    classify,
    withRetry,
    type RetryHooks,
    type RetryPolicy,
} from "./retry";
import type { Registry } from "./roles";
import { withTimeout } from "./signal";
import type {
    CallContext,
    GenerateImageInput,
    GenerateImageResult,
    ImageAi,
    ImageSize,
    ModelCallRecord,
    ModelCallSink,
} from "./types";

export type CreateImageAiDependencies = {
    config: AiConfig;
    registry: Registry;
    rates: RateTable;
    retry: RetryPolicy;
    timeoutMs: number;
    storage: Storage;
    onCall: ModelCallSink;
    hooks?: RetryHooks;
    now?: () => number;
};

type FalImage = {
    url?: string;
    content_type?: string;
    width?: number;
    height?: number;
};

const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
};

function extensionFor(contentType: string): string {
    const extension = EXTENSION_BY_CONTENT_TYPE[contentType];
    if (!extension) {
        throw new AiError(
            "invalid_request",
            `Unsupported image content type from provider: "${contentType}"`,
        );
    }
    return extension;
}

/**
 * Image generation calls fal directly. Reference-image and LoRA parameters are
 * provider-specific and an abstraction would leak them anyway.
 */
export function createImageAi(deps: CreateImageAiDependencies): ImageAi {
    const fal: FalClient = createFalClient({
        credentials: deps.config.FAL_KEY,
    });
    const now = deps.now ?? (() => Date.now());

    return {
        async generate(
            input: GenerateImageInput,
            context: CallContext,
        ): Promise<GenerateImageResult> {
            const binding = deps.registry.image[input.role];
            const bucket = input.bucket ?? "public";
            const policy: RetryPolicy = {
                ...deps.retry,
                maxAttempts: context.maxAttempts ?? deps.retry.maxAttempts,
            };

            const startedAt = now();
            let attempts = 0;

            const emit = (
                partial: Pick<ModelCallRecord, "outcome"> &
                    Partial<ModelCallRecord>,
            ): ModelCallRecord => {
                const record: ModelCallRecord = {
                    requestId: context.requestId,
                    role: input.role,
                    resolvedModel: binding.model,
                    latencyMs: now() - startedAt,
                    inputTokens: null,
                    outputTokens: null,
                    imageCount: null,
                    estimatedCostUsd: 0,
                    attempts,
                    ...partial,
                };
                deps.onCall(record);
                return record;
            };

            try {
                const { bytes, contentType, size } = await withRetry(
                    policy,
                    async () => {
                        attempts += 1;
                        const signal = withTimeout(
                            deps.timeoutMs,
                            context.signal,
                        );

                        const response = await fal
                            .subscribe(binding.model, {
                                input: {
                                    prompt: input.prompt,
                                    ...(input.size
                                        ? {
                                              image_size: {
                                                  width: input.size.width,
                                                  height: input.size.height,
                                              },
                                          }
                                        : {}),
                                    ...(input.referenceImageUrls?.length
                                        ? {
                                              image_urls:
                                                  input.referenceImageUrls,
                                          }
                                        : {}),
                                    ...(input.lora
                                        ? {
                                              loras: [
                                                  {
                                                      path: input.lora.id,
                                                      scale:
                                                          input.lora.scale ?? 1,
                                                  },
                                              ],
                                          }
                                        : {}),
                                    ...(input.seed !== undefined
                                        ? { seed: input.seed }
                                        : {}),
                                    num_images: 1,
                                },
                                abortSignal: signal,
                            })
                            // `classify` already digs fal's own sentence out
                            // of the error body; the request id is fal's and
                            // is the first thing their support asks for, so
                            // it is carried into the message here.
                            .catch((raw: unknown) => {
                                const error = classify(raw);
                                const requestId = (
                                    raw as { requestId?: unknown }
                                ).requestId;
                                if (
                                    typeof requestId !== "string" ||
                                    requestId.length === 0
                                ) {
                                    throw error;
                                }
                                throw new AiError(
                                    error.kind,
                                    `${error.message} (fal request ${requestId})`,
                                    { cause: raw, status: error.status },
                                );
                            });

                        const data = response.data as
                            { images?: FalImage[] } | undefined;
                        const image = data?.images?.[0];
                        if (!image?.url) {
                            throw new AiError(
                                "server_error",
                                `fal returned no image for role ${input.role}`,
                            );
                        }

                        // The provider URL is fetched here and never returned. It
                        // expires; the storage key does not.
                        const fetched = await fetch(image.url, { signal });
                        if (!fetched.ok) {
                            throw new AiError(
                                fetched.status >= 500
                                    ? "server_error"
                                    : "invalid_request",
                                `Fetching the generated image failed with ${fetched.status}`,
                                { status: fetched.status },
                            );
                        }

                        const resolvedType =
                            image.content_type ??
                            fetched.headers.get("content-type") ??
                            "image/png";

                        return {
                            bytes: new Uint8Array(await fetched.arrayBuffer()),
                            contentType:
                                resolvedType.split(";")[0] ?? "image/png",
                            size:
                                image.width && image.height
                                    ? ({
                                          width: image.width,
                                          height: image.height,
                                      } as ImageSize)
                                    : (input.size ?? null),
                        };
                    },
                    deps.hooks,
                );

                // Writes to object storage **before returning**, and returns a
                // storage key, not a provider URL. This is what contains the swap
                // cost: no caller can persist a link that expires.
                const put = await deps.storage.put(
                    bucket,
                    input.destination,
                    extensionFor(contentType),
                    bytes,
                    { contentType },
                );

                const megapixels = size
                    ? (size.width * size.height) / 1_000_000
                    : undefined;

                const record = emit({
                    outcome: "ok",
                    imageCount: 1,
                    estimatedCostUsd: estimateImageCost(
                        input.role,
                        { imageCount: 1, megapixelsEach: megapixels },
                        deps.rates,
                    ),
                });

                return {
                    key: put.key,
                    bucket,
                    publicUrl: put.publicUrl,
                    contentType,
                    size,
                    record,
                };
            } catch (raw) {
                const error = classify(raw);
                emit({ outcome: "error", failureKind: error.kind });
                throw error;
            }
        },
    };
}
