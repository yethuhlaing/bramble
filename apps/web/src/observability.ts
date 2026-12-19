import type { ModelCallRecord } from "@bramble/ai";
import type { CacheWarning } from "@bramble/cache";
import * as Sentry from "@sentry/nextjs";
import { PostHog } from "posthog-node";

import { ENV } from "./env.server";

/**
 * Server-side observability sinks.
 *
 * The platform packages take no observability dependency of their own: they
 * emit records and warnings to callbacks, and the wiring lives here, beside
 * the rest of the composition. That is what keeps them testable without a
 * Sentry stub.
 */

/** Null when no project key is configured, which is the local default. */
export const posthog: PostHog | null = ENV.BRAMBLE_PUBLIC_POSTHOG_PROJECT_TOKEN
    ? new PostHog(ENV.BRAMBLE_PUBLIC_POSTHOG_PROJECT_TOKEN, {
          host: ENV.BRAMBLE_PUBLIC_POSTHOG_HOST,
          // Jobs run in short-lived invocations; batching would lose events.
          flushAt: 1,
          flushInterval: 0,
      })
    : null;

/**
 * Tags the active Sentry scope with the request identifier, so a failure
 * anywhere downstream is attributable to the request that triggered it —
 * including inside a job function, which runs in its own invocation minutes
 * later.
 */
export function tagRequest(requestId: string): void {
    Sentry.getCurrentScope().setTag("request_id", requestId);
}

/** One provider call. Latency and cost land beside the request that caused them. */
export function recordModelCall(record: ModelCallRecord): void {
    Sentry.addBreadcrumb({
        category: "ai",
        level: record.outcome === "ok" ? "info" : "error",
        message: `${record.role} → ${record.resolvedModel}`,
        data: { ...record },
    });

    posthog?.capture({
        distinctId: record.requestId,
        event: "model_call",
        properties: {
            request_id: record.requestId,
            role: record.role,
            resolved_model: record.resolvedModel,
            latency_ms: record.latencyMs,
            input_tokens: record.inputTokens,
            output_tokens: record.outputTokens,
            image_count: record.imageCount,
            character_count: record.characterCount,
            estimated_cost_usd: record.estimatedCostUsd,
            attempts: record.attempts,
            outcome: record.outcome,
            failure_kind: record.failureKind ?? null,
        },
    });
}

/**
 * A fail-open cache decision. This is a warning, not an error: the operation
 * proceeded. It still needs to be visible, because a rate limiter that is
 * silently not enforcing looks exactly like one that is.
 */
export function warnDegraded(warning: CacheWarning): void {
    Sentry.captureMessage(`cache degraded: ${warning.operation}`, {
        level: "warning",
        extra: { key: warning.key, cause: String(warning.cause) },
    });
}
