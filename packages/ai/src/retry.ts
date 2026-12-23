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

/**
 * The provider's own words, dug out of the error body.
 *
 * fal answers a refused call with `{"detail": "..."}`, and its client builds
 * the thrown error's message from `body.message` — which fal never sets — so
 * the message collapses to the bare status text ("Forbidden") and the only
 * sentence that says *why* is thrown away. Operators then read `auth 403:
 * Forbidden` for an exhausted balance. So the body is read directly.
 */
function detailOf(error: unknown): string | undefined {
    const body = (error as { body?: unknown } | null | undefined)?.body;
    if (!body || typeof body !== "object") return undefined;
    const fields = body as {
        detail?: unknown;
        message?: unknown;
        error?: unknown;
    };
    for (const value of [fields.detail, fields.message, fields.error]) {
        if (typeof value === "string" && value.length > 0) return value;
    }
    // FastAPI validation errors: a list of `{ loc, msg }` entries.
    if (Array.isArray(fields.detail)) {
        const messages = fields.detail
            .map((entry) =>
                entry && typeof entry === "object" && "msg" in entry
                    ? String((entry as { msg: unknown }).msg)
                    : typeof entry === "string"
                      ? entry
                      : "",
            )
            .filter((entry) => entry.length > 0);
        if (messages.length > 0) return messages.join("; ");
    }
    return undefined;
}

const BILLING_PATTERN =
    /(prepayment credits|credits? (?:are|is|have been) depleted|billing (?:account|details|is)|insufficient (?:funds|credit|credits|balance)|exhausted balance|balance (?:is )?exhausted|top[- ]?up|payment required|quota.{0,20}exceeded.{0,40}billing)/i;

// fal's video endpoints answer a moderated input with a 422 whose detail
// says the content was "flagged" or is "NSFW"; the image endpoints say
// "safety" or "content policy".
const REFUSAL_PATTERN =
    /(content[_ ]?(policy|filter|refus)|safety|blocked|prohibited|moderation|flagged|nsfw)/i;
const TIMEOUT_PATTERN = /(timeout|timed out|etimedout|aborted)/i;

/** Maps an unknown thrown value onto a failure kind. */
export function classify(error: unknown): AiError {
    if (error instanceof AiError) return error;

    const status = statusOf(error);
    const thrown =
        error instanceof Error
            ? error.message
            : String(error ?? "unknown error");
    const detail = detailOf(error);
    const message =
        detail && !thrown.includes(detail)
            ? `${thrown}: ${detail}`
            : (detail ?? thrown);

    // Billing is decided first: fal reports an exhausted balance as 403, and
    // calling that "auth" sends an operator hunting for a revoked key.
    if (status === 402 || BILLING_PATTERN.test(message)) {
        return new AiError("quota_exhausted", message, {
            cause: error,
            status,
        });
    }
    if (status === 401 || status === 403) {
        return new AiError("auth", message, { cause: error, status });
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

/**
 * Whether a thrown value is the provider's moderation saying no, as opposed
 * to a failure. A refusal is never retried as it stands (it would buy the
 * same no); a caller may instead ask again with a tamer input.
 */
export function isRefusal(error: unknown): boolean {
    return classify(error).kind === "content_refusal";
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
