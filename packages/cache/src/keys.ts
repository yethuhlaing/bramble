/**
 * Key builders.
 *
 * Namespacing is applied here, inside the package. Call sites never
 * concatenate key strings: the branded key types below cannot be produced by
 * string literals, so an un-namespaced key is a compile error.
 */

declare const keyBrand: unique symbol;

type Branded<Namespace extends string> = string & {
    readonly [keyBrand]: Namespace;
};

/** `cache:` — computed values. Every write carries an explicit TTL. */
export type CacheKey = Branded<"cache">;
/** `rl:` — rate limit counters, TTL is the window length. */
export type RateLimitKey = Branded<"rl">;
/** `job:` — job progress and idempotency keys. */
export type JobKey = Branded<"job">;

/** Any key this package understands. */
export type AnyKey = CacheKey | RateLimitKey | JobKey;

const SEPARATOR = ":";

function segment(value: string): string {
    if (value.length === 0) {
        throw new Error("Key segments must not be empty");
    }
    if (value.includes(SEPARATOR)) {
        throw new Error(
            `Key segments must not contain "${SEPARATOR}": received "${value}"`,
        );
    }
    return value;
}

function join(namespace: string, parts: readonly string[]): string {
    return [namespace, ...parts.map(segment)].join(SEPARATOR);
}

/** `cache:<...parts>` */
export function cacheKey(...parts: readonly [string, ...string[]]): CacheKey {
    return join("cache", parts) as CacheKey;
}

/** `rl:<action>:<subject>` — one counter per action per subject. */
export function rateLimitKey(action: string, subject: string): RateLimitKey {
    return join("rl", [action, subject]) as RateLimitKey;
}

/** `job:progress:<jobId>` — the current progress snapshot for a job. */
export function jobProgressKey(jobId: string): JobKey {
    return join("job", ["progress", jobId]) as JobKey;
}

/** `job:stream:<jobId>` — the append-only progress event stream for a job. */
export function jobStreamKey(jobId: string): JobKey {
    return join("job", ["stream", jobId]) as JobKey;
}

/** `job:idem:<scope>:<key>` — a caller-supplied idempotency claim. */
export function jobIdempotencyKey(scope: string, key: string): JobKey {
    return join("job", ["idem", scope, key]) as JobKey;
}

/** Parses any built key back into its namespace and segments. */
export function parseKey(key: AnyKey): {
    namespace: "cache" | "rl" | "job";
    parts: string[];
} {
    const [namespace, ...parts] = key.split(SEPARATOR);
    if (namespace !== "cache" && namespace !== "rl" && namespace !== "job") {
        throw new Error(`Unrecognised key namespace: "${String(namespace)}"`);
    }
    return { namespace, parts };
}
