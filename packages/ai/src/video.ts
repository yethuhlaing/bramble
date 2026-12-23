import { createFalClient, type FalClient } from "@fal-ai/client";
import type { Storage } from "@bramble/storage";

import type { AiConfig } from "./config";
import { estimateVideoCost, type RateTable } from "./cost";
import {
    AiError,
    classify,
    withRetry,
    type RetryHooks,
    type RetryPolicy,
} from "./retry";
import type { Registry, VideoRole } from "./roles";
import { withTimeout } from "./signal";
import type {
    CallContext,
    GenerateVideoInput,
    GenerateVideoResult,
    ModelCallRecord,
    ModelCallSink,
    VideoAi,
} from "./types";
import {
    assertSupportedClip,
    boundVideoModel,
    falVideoInput,
} from "./video-input";

/**
 * The slice of fal's client this module uses: its queue. Narrowed so a test
 * can hand in a stub without a network.
 */
export type FalQueue = Pick<
    FalClient["queue"],
    "submit" | "status" | "result" | "cancel"
>;

export type CreateVideoAiDependencies = {
    config: AiConfig;
    registry: Registry;
    rates: RateTable;
    retry: RetryPolicy;
    storage: Storage;
    onCall: ModelCallSink;
    /**
     * Per-attempt ceiling from submit to stored clip. A clip takes a minute
     * or more and may wait in fal's queue first, so this is far above the
     * text and image ceiling.
     */
    timeoutMs?: number;
    /** How long to wait between queue status checks. */
    pollIntervalMs?: number;
    /** Injectable for tests; a fal client built from the key otherwise. */
    queue?: FalQueue;
    hooks?: RetryHooks;
    now?: () => number;
    /** Injectable for tests; the platform's `fetch` otherwise. */
    fetch?: typeof fetch;
};

const DEFAULT_VIDEO_TIMEOUT_MS = 10 * 60_000;
const DEFAULT_POLL_INTERVAL_MS = 5_000;

type FalVideoOutput = {
    video?: { url?: string; content_type?: string };
};

/**
 * Image-to-video through fal's queue: submit, poll the status until it is
 * completed, then read the result. Not `subscribe`'s single blocking call,
 * because a clip outlives any one HTTP request and a queued request keeps
 * running (and billing) whether or not anyone is still holding it open.
 *
 * Each attempt is submit-to-stored; the package's retry policy retries a
 * transient failure as a fresh submission. A moderation refusal is
 * terminal and surfaces as `content_refusal` (`isRefusal`), so the caller
 * can try a tamer Motion Note rather than the same one again.
 */
export function createVideoAi(deps: CreateVideoAiDependencies): VideoAi {
    const queue: FalQueue =
        deps.queue ??
        createFalClient({ credentials: deps.config.FAL_KEY }).queue;
    const now = deps.now ?? (() => Date.now());
    const fetchImpl = deps.fetch ?? fetch;
    const timeoutMs = deps.timeoutMs ?? DEFAULT_VIDEO_TIMEOUT_MS;
    const pollIntervalMs = deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    const sleep =
        deps.hooks?.sleep ??
        ((ms: number) =>
            new Promise<void>((resolve) => setTimeout(resolve, ms)));

    /** One clip from submit to bytes, under one abort signal. */
    async function makeClip(
        model: string,
        input: GenerateVideoInput,
        signal: AbortSignal,
    ): Promise<{ bytes: Uint8Array; contentType: string }> {
        let requestId: string | undefined;
        try {
            const submitted = await queue.submit(model, {
                input: falVideoInput(model, input),
                abortSignal: signal,
            });
            requestId = submitted.request_id;

            for (;;) {
                const state = await queue.status(model, {
                    requestId,
                    abortSignal: signal,
                });
                if (state.status === "COMPLETED") break;
                signal.throwIfAborted();
                await sleep(pollIntervalMs);
                signal.throwIfAborted();
            }

            const result = await queue.result(model, {
                requestId,
                abortSignal: signal,
            });
            const video = (result.data as FalVideoOutput | undefined)?.video;
            if (!video?.url) {
                throw new AiError(
                    "server_error",
                    `fal returned no video for ${model}`,
                );
            }

            // The provider URL is fetched here and never returned: it
            // expires, the storage key does not.
            const fetched = await fetchImpl(video.url, { signal });
            if (!fetched.ok) {
                throw new AiError(
                    fetched.status >= 500 ? "server_error" : "invalid_request",
                    `Fetching the generated clip failed with ${fetched.status}`,
                    { status: fetched.status },
                );
            }
            const contentType = (
                video.content_type ??
                fetched.headers.get("content-type") ??
                "video/mp4"
            ).split(";")[0]!;
            return {
                bytes: new Uint8Array(await fetched.arrayBuffer()),
                contentType,
            };
        } catch (raw) {
            // A request given up on keeps running at fal, and a retry would
            // pay for a second clip beside it. Best effort: once a clip is
            // being made, fal may not stop it.
            if (requestId && signal.aborted) {
                await queue.cancel(model, { requestId }).catch(() => undefined);
            }
            // fal's request id is the first thing its support asks for, so
            // it rides on the message, as on an image call.
            const error = classify(raw);
            if (!requestId) throw error;
            throw new AiError(
                error.kind,
                `${error.message} (fal request ${requestId})`,
                { cause: raw, status: error.status },
            );
        }
    }

    return {
        bound: (role: VideoRole) => boundVideoModel(deps.registry, role),

        async generate(
            input: GenerateVideoInput,
            context: CallContext,
        ): Promise<GenerateVideoResult> {
            // Refused before any request: nothing is recorded, nothing billed.
            const bound = boundVideoModel(deps.registry, input.role);
            assertSupportedClip(bound, input);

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
                    resolvedModel: bound.model,
                    latencyMs: now() - startedAt,
                    inputTokens: null,
                    outputTokens: null,
                    imageCount: null,
                    characterCount: null,
                    videoSeconds: input.seconds,
                    estimatedCostUsd: 0,
                    attempts,
                    ...partial,
                };
                deps.onCall(record);
                return record;
            };

            try {
                const { bytes, contentType } = await withRetry(
                    policy,
                    () => {
                        attempts += 1;
                        return makeClip(
                            bound.model,
                            input,
                            withTimeout(timeoutMs, context.signal),
                        );
                    },
                    deps.hooks,
                );

                const put = await deps.storage.put(
                    "private",
                    input.destination,
                    "mp4",
                    bytes,
                    { contentType },
                );

                const record = emit({
                    outcome: "ok",
                    estimatedCostUsd: estimateVideoCost(
                        input.role,
                        {
                            seconds: input.seconds,
                            model: bound.model,
                            resolution: input.resolution,
                        },
                        deps.rates,
                    ),
                });

                return {
                    key: put.key,
                    bucket: "private",
                    contentType,
                    seconds: input.seconds,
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
