/**
 * Retry policy.
 *
 * Transient failures (timeout, rate limit, 5xx) are retried with exponential
 * backoff and jitter. Terminal failures (content refusal, invalid request,
 * auth) are surfaced immediately: **retrying a content refusal spends money
 * for a guaranteed failure.**
 */

export type FailureKind =
    | "timeout"
    | "rate_limit"
    | "server_error"
    | "quota_exhausted"
    | "content_refusal"
    | "invalid_request"
    | "auth"
    | "unknown";

const TRANSIENT: ReadonlySet<FailureKind> = new Set([
    "timeout",
    "rate_limit",
    "server_error",
]);

export class AiError extends Error {
    readonly kind: FailureKind;
    readonly retryable: boolean;
    readonly status: number | undefined;

    constructor(
        kind: FailureKind,
        message: string,
        options: { cause?: unknown; status?: number } = {},
    ) {
        super(message, { cause: options.cause });
        this.name = "AiError";
        this.kind = kind;
        this.retryable = TRANSIENT.has(kind);
        this.status = options.status;
    }
}

/** Raised when a model's output does not satisfy the caller's schema. */
export class AiParseError extends AiError {
    readonly raw: unknown;

    constructor(message: string, raw: unknown, cause?: unknown) {
        super("invalid_request", message, { cause });
        this.name = "AiParseError";
        this.raw = raw;
    }
}

function statusOf(error: unknown): number | undefined {
    const candidate = error as
        | {
              status?: unknown;
              statusCode?: unknown;
              response?: { status?: unknown };
          }
        | null
        | undefined;
    for (const value of [
        candidate?.status,
        candidate?.statusCode,
        candidate?.response?.status,
    ]) {
        if (typeof value === "number") return value;
    }
    return undefined;
}

const BILLING_PATTERN =
    /(prepayment credits|credits? (?:are|is|have been) depleted|billing (?:account|details|is)|insufficient (?:funds|credit|credits|balance)|payment required|quota.{0,20}exceeded.{0,40}billing)/i;

const REFUSAL_PATTERN =
    /(content[_ ]?(policy|filter|refus)|safety|blocked|prohibited|moderation)/i;
const TIMEOUT_PATTERN = /(timeout|timed out|etimedout|aborted)/i;

/** Maps an unknown thrown value onto a failure kind. */
export function classify(error: unknown): AiError {
    if (error instanceof AiError) return error;

    const status = statusOf(error);
    const message =
        error instanceof Error
            ? error.message
            : String(error ?? "unknown error");

    if (status === 401 || status === 403) {
        return new AiError("auth", message, { cause: error, status });
    }
    if (status === 402 || BILLING_PATTERN.test(message)) {
        return new AiError("quota_exhausted", message, {
            cause: error,
            status,
        });
    }
    if (status === 429) {
        return new AiError("rate_limit", message, { cause: error, status });
    }
    if (status !== undefined && status >= 500) {
        return new AiError("server_error", message, { cause: error, status });
    }
    if (REFUSAL_PATTERN.test(message)) {
        return new AiError("content_refusal", message, {
            cause: error,
            status,
        });
    }
    if (status === 400 || status === 422) {
        return new AiError("invalid_request", message, {
            cause: error,
            status,
        });
    }
    if (TIMEOUT_PATTERN.test(message)) {
        return new AiError("timeout", message, { cause: error, status });
    }
    return new AiError("unknown", message, { cause: error, status });
}

export type RetryPolicy = {
    /** Total attempts, including the first. */
    maxAttempts: number;
    baseDelayMs: number;
    maxDelayMs: number;
};

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
    maxAttempts: 3,
    baseDelayMs: 500,
    maxDelayMs: 8_000,
};

/** Full-jitter exponential backoff. */
export function backoffDelayMs(
    attempt: number,
    policy: RetryPolicy,
    random: () => number = Math.random,
): number {
    const ceiling = Math.min(
        policy.maxDelayMs,
        policy.baseDelayMs * 2 ** (attempt - 1),
    );
    return Math.round(random() * ceiling);
}

export type RetryHooks = {
    sleep?: (ms: number) => Promise<void>;
    random?: () => number;
};

export async function withRetry<T>(
    policy: RetryPolicy,
    operation: () => Promise<T>,
    hooks: RetryHooks = {},
): Promise<T> {
    const sleep =
        hooks.sleep ??
        ((ms: number) =>
            new Promise<void>((resolve) => setTimeout(resolve, ms)));

    let attempt = 0;
    for (;;) {
        attempt += 1;
        try {
            return await operation();
        } catch (raw) {
            const error = classify(raw);
            if (!error.retryable || attempt >= policy.maxAttempts) throw error;
            await sleep(backoffDelayMs(attempt, policy, hooks.random));
        }
    }
}
