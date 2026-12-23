import type { AiConfig } from "./config";
import { estimateSpeechCost, type RateTable } from "./cost";
import { mp3DurationSeconds } from "./mp3";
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
    ModelCallRecord,
    ModelCallSink,
    SpeakInput,
    SpeakResult,
    SpeechAi,
} from "./types";

export type CreateSpeechAiDependencies = {
    config: AiConfig;
    registry: Registry;
    rates: RateTable;
    retry: RetryPolicy;
    timeoutMs: number;
    onCall: ModelCallSink;
    hooks?: RetryHooks;
    now?: () => number;
    /** Injectable for tests; the platform's `fetch` otherwise. */
    fetch?: typeof fetch;
};

const ELEVENLABS_BASE_URL = "https://api.elevenlabs.io";

/**
 * MP3 at 44.1 kHz / 128 kbps: the format every ElevenLabs plan may request,
 * and what `mp3DurationSeconds` measures.
 */
const OUTPUT_FORMAT = "mp3_44100_128";
const MIME_TYPE = "audio/mpeg";

/**
 * The provider's own sentence, dug out of an ElevenLabs error body.
 *
 * ElevenLabs answers with `{"detail": {"status": "...", "message": "..."}}`
 * for its own refusals and `{"detail": "..."}` or a FastAPI validation list
 * for the rest. `classify` reads a string `detail`, so the nested shape is
 * flattened here and the rest is left for it.
 */
function errorFor(status: number, body: unknown): Error {
    const detail = (body as { detail?: unknown } | null | undefined)?.detail;
    const flattened =
        detail && typeof detail === "object" && !Array.isArray(detail)
            ? ((detail as { message?: unknown }).message ??
              (detail as { status?: unknown }).status)
            : detail;
    const error = new Error(`ElevenLabs responded ${status}`);
    Object.assign(error, {
        name: "ElevenLabsError",
        status,
        body: { detail: flattened },
    });
    return error;
}

/**
 * Speech calls ElevenLabs over plain `fetch`. The endpoint is one POST that
 * returns audio bytes; an SDK would add a dependency for a single URL and
 * would retry on its own, outside this package's one retry policy.
 */
export function createSpeechAi(deps: CreateSpeechAiDependencies): SpeechAi {
    const now = deps.now ?? (() => Date.now());
    const fetchImpl = deps.fetch ?? fetch;

    return {
        async speak(
            input: SpeakInput,
            context: CallContext,
        ): Promise<SpeakResult> {
            const binding = deps.registry.speech[input.role];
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
                    characterCount: input.text.length,
                    videoSeconds: null,
                    estimatedCostUsd: 0,
                    attempts,
                    ...partial,
                };
                deps.onCall(record);
                return record;
            };

            try {
                const bytes = await withRetry(
                    policy,
                    async () => {
                        attempts += 1;
                        const signal = withTimeout(
                            deps.timeoutMs,
                            context.signal,
                        );

                        const url = new URL(
                            `/v1/text-to-speech/${encodeURIComponent(input.voice)}`,
                            ELEVENLABS_BASE_URL,
                        );
                        url.searchParams.set("output_format", OUTPUT_FORMAT);

                        const response = await fetchImpl(url, {
                            method: "POST",
                            headers: {
                                "xi-api-key": deps.config.ELEVENLABS_API_KEY,
                                "content-type": "application/json",
                                accept: MIME_TYPE,
                            },
                            body: JSON.stringify({
                                text: input.text,
                                model_id: binding.model,
                            }),
                            signal,
                        });

                        if (!response.ok) {
                            const body: unknown = await response
                                .json()
                                .catch(() => undefined);
                            throw errorFor(response.status, body);
                        }

                        return new Uint8Array(await response.arrayBuffer());
                    },
                    deps.hooks,
                );

                const durationSeconds = mp3DurationSeconds(bytes);
                if (durationSeconds === null) {
                    throw new AiError(
                        "server_error",
                        `ElevenLabs returned no MP3 audio for role ${input.role}`,
                    );
                }

                const record = emit({
                    outcome: "ok",
                    estimatedCostUsd: estimateSpeechCost(
                        input.role,
                        { characters: input.text.length, model: binding.model },
                        deps.rates,
                    ),
                });

                return { bytes, durationSeconds, mimeType: MIME_TYPE, record };
            } catch (raw) {
                const error = classify(raw);
                emit({ outcome: "error", failureKind: error.kind });
                throw error;
            }
        },
    };
}
