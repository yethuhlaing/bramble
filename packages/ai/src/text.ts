import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { Output, generateText } from "ai";
import type { z } from "zod";

import type { AiConfig } from "./config";
import { estimateTextCost, type RateTable } from "./cost";
import {
    AiParseError,
    classify,
    withRetry,
    type RetryHooks,
    type RetryPolicy,
} from "./retry";
import type { Registry } from "./roles";
import { withTimeout } from "./signal";
import type {
    CallContext,
    GenerateTextInput,
    GenerateTextResult,
    ModelCallRecord,
    ModelCallSink,
    TextAi,
} from "./types";

export type CreateTextAiDependencies = {
    config: AiConfig;
    registry: Registry;
    rates: RateTable;
    retry: RetryPolicy;
    timeoutMs: number;
    onCall: ModelCallSink;
    hooks?: RetryHooks;
    now?: () => number;
};

/**
 * Text generation goes through the Vercel AI SDK, so the provider is a
 * one-line swap, and always returns **validated structured output**: there is
 * no raw-string return, because offering one invites unvalidated parsing at
 * call sites.
 */
export function createTextAi(deps: CreateTextAiDependencies): TextAi {
    const google = createGoogleGenerativeAI({
        apiKey: deps.config.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    const now = deps.now ?? (() => Date.now());

    return {
        async generate<Schema extends z.ZodType>(
            input: GenerateTextInput<Schema>,
            context: CallContext,
        ): Promise<GenerateTextResult<z.infer<Schema>>> {
            const binding = deps.registry.text[input.role];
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
                const result = await withRetry(
                    policy,
                    async () => {
                        attempts += 1;
                        return generateText({
                            model: google(binding.model),
                            output: Output.object({ schema: input.schema }),
                            prompt: input.prompt,
                            system: input.system,
                            temperature: input.temperature,
                            maxOutputTokens: input.maxOutputTokens,
                            abortSignal: withTimeout(
                                deps.timeoutMs,
                                context.signal,
                            ),
                            maxRetries: 0, // retries are this package's policy, not the SDK's
                        });
                    },
                    deps.hooks,
                );

                const inputTokens = result.usage?.inputTokens ?? 0;
                const outputTokens = result.usage?.outputTokens ?? 0;

                const record = emit({
                    outcome: "ok",
                    inputTokens,
                    outputTokens,
                    estimatedCostUsd: estimateTextCost(
                        input.role,
                        { inputTokens, outputTokens },
                        deps.rates,
                    ),
                });

                // The `Output.object` setting validates against the schema, but a
                // provider that returns something unparseable surfaces as a typed
                // parse error here rather than as an untyped throw at the call site.
                const parsed = input.schema.safeParse(result.output);
                if (!parsed.success) {
                    throw new AiParseError(
                        `Model output failed schema validation for role ${input.role}`,
                        result.output,
                        parsed.error,
                    );
                }

                return { value: parsed.data as z.infer<Schema>, record };
            } catch (raw) {
                const error = classify(raw);
                emit({ outcome: "error", failureKind: error.kind });
                throw error;
            }
        },
    };
}
