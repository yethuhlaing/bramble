import type { CacheKey, JobKey, RateLimitKey } from "./keys";

/** A TTL in whole seconds. There is no "forever". */
export type TtlSeconds = number;

export type RateLimitOptions = {
    /** Permitted operations inside one window. */
    limit: number;
    /** Window length in seconds. Doubles as the counter's TTL. */
    windowSeconds: number;
};

export type RateLimitResult = {
    /** Whether the caller may proceed. */
    allowed: boolean;
    /** Operations left in the current window. */
    remaining: number;
    limit: number;
    /** Unix epoch milliseconds at which the window resets. */
    resetAt: number;
    /**
     * True when the limiter could not reach Redis and failed open. The caller
     * proceeded, but the decision was not enforced.
     */
    degraded: boolean;
};

/** One observed progress transition for a job. */
export type ProgressEvent = {
    /** Monotonic within a job: later events sort after earlier ones. */
    id: string;
    jobId: string;
    /** Caller-defined state name, e.g. "illustrating". */
    state: string;
    /** 0-1 where known, otherwise null. */
    ratio: number | null;
    message?: string;
    /**
     * Caller-defined structured payload, stored and replayed verbatim.
     *
     * A `message` is prose for a human; this is what a UI can actually draw
     * from — which Pages are written, which are painted — and it rides on
     * every event so a client that connects mid-job reconstructs the whole
     * picture from the latest snapshot alone, with no replay of the stream.
     */
    data?: Record<string, unknown>;
    /** True for the last event of a job, success or failure. */
    terminal: boolean;
    at: number;
};

/** A progress transition as published, before the store assigns an id. */
export type ProgressInput = Omit<ProgressEvent, "id" | "jobId" | "at">;

/**
 * A warning raised by the cache itself — almost always a fail-open rate limit
 * decision. The application supplies a sink so this package stays free of any
 * logging or observability dependency.
 */
export type CacheWarning = {
    operation: string;
    key?: string;
    cause: unknown;
};

export type CacheWarningSink = (warning: CacheWarning) => void;

/**
 * The dependency contract. Consumers depend on this interface; both the
 * Upstash-backed implementation and the in-memory fake satisfy it, so they are
 * substitutable by construction.
 */
export interface Cache {
    // --- cache: namespace -----------------------------------------------

    get<T>(key: CacheKey): Promise<T | null>;
    /** Every write takes an explicit TTL. There is no default to forget. */
    set<T>(key: CacheKey, value: T, ttlSeconds: TtlSeconds): Promise<void>;
    /** Read-through: on a miss, computes, writes with `ttlSeconds`, returns. */
    getOrSet<T>(
        key: CacheKey,
        ttlSeconds: TtlSeconds,
        compute: () => Promise<T>,
    ): Promise<T>;
    delete(key: CacheKey): Promise<void>;

    // --- rl: namespace ---------------------------------------------------

    /**
     * Fixed-window counter. **Fails open**: if Redis is unreachable the
     * operation is allowed and a warning is recorded.
     */
    rateLimit(
        key: RateLimitKey,
        options: RateLimitOptions,
    ): Promise<RateLimitResult>;

    // --- job: namespace --------------------------------------------------

    /**
     * Records a progress transition: writes the snapshot and appends to the
     * job's event stream. Called once per transition, never per client tick.
     */
    publishProgress(
        jobId: string,
        event: ProgressInput,
        ttlSeconds: TtlSeconds,
    ): Promise<ProgressEvent>;

    /** The latest snapshot, for a client that connects mid-job. */
    readProgress(jobId: string): Promise<ProgressEvent | null>;

    /** Events strictly after `afterId`, oldest first. Pass null to read all. */
    readProgressSince(
        jobId: string,
        afterId: string | null,
    ): Promise<ProgressEvent[]>;

    /**
     * Claims an idempotency key. Returns true for the first caller inside the
     * window and false for every duplicate.
     */
    claimIdempotency(key: JobKey, ttlSeconds: TtlSeconds): Promise<boolean>;

    /** Reachability probe for the health endpoint. */
    ping(): Promise<boolean>;
}
