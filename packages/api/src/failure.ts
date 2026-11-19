import { AiError, type FailureKind } from "@bramble/ai";

/**
 * One place that decides what a failure *says*.
 *
 * Provider messages are written for whoever holds the API key, not for a
 * Guardian: "Your prepayment credits are depleted" names our billing problem
 * on a family's screen. So a failure crossing the boundary carries two
 * strings — `reason`, shown to the Guardian, and `detail`, kept for the logs
 * and the audit row — and the provider's own words only ever go in `detail`.
 */
export type Failure = {
    /** Guardian-facing. Never a provider message. */
    reason: string;
    /** Stable code for logs, metrics, and the audit row. */
    code: FailureKind | "refused" | "internal";
    /** Whether trying the same thing again could plausibly work. */
    retryable: boolean;
    /** Server-side only: the original message, with its failure kind. */
    detail: string;
};

/**
 * An error whose own message is already written for a Guardian — a safety
 * refusal, a Reading Level violation. Those messages pass through unchanged;
 * everything else is translated.
 */
export class GuardianFacingError extends Error {}

/** Guardian-facing text per failure kind. Short, warm, never diagnostic. */
const REASON: Record<FailureKind, string> = {
    timeout: "The drawing desk did not answer in time.",
    rate_limit: "The drawing desk is busy right now.",
    server_error: "The drawing desk is having trouble.",
    quota_exhausted:
        "The drawing desk is closed right now — we know, and we are on it.",
    auth: "The drawing desk is closed right now — we know, and we are on it.",
    content_refusal: "Something in this one was not safe to tell.",
    invalid_request: "Something went wrong while writing this one.",
    unknown: "Something went wrong while writing this one.",
};

export function describeFailure(error: unknown): Failure {
    if (error instanceof GuardianFacingError) {
        return {
            reason: error.message,
            code: "refused",
            retryable: false,
            detail: error.message,
        };
    }

    if (error instanceof AiError) {
        return {
            reason: REASON[error.kind],
            code: error.kind,
            retryable: error.retryable,
            detail: `${error.kind}${error.status ? ` ${error.status}` : ""}: ${error.message}`,
        };
    }

    return {
        reason: REASON.unknown,
        code: "internal",
        retryable: false,
        detail: error instanceof Error ? error.message : String(error),
    };
}

/**
 * The server-side half: one structured line per failure, carrying the
 * request identifier that links it to the job and to its provider calls.
 * `console.error` is the sink because this package takes no observability
 * dependency; the platform collects it, and Sentry picks it up.
 */
export function logFailure(
    scope: string,
    context: Record<string, unknown>,
    failure: Failure,
): void {
    console.error(
        `[${scope}] ${failure.code}`,
        JSON.stringify({
            ...context,
            code: failure.code,
            detail: failure.detail,
        }),
    );
}
