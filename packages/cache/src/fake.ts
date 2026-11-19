import {
    jobProgressKey,
    jobStreamKey,
    type CacheKey,
    type JobKey,
    type RateLimitKey,
} from "./keys";
import type {
    Cache,
    ProgressEvent,
    ProgressInput,
    RateLimitOptions,
    RateLimitResult,
    TtlSeconds,
} from "./types";

export type FakeCacheOptions = {
    /**
     * Makes every Redis-backed operation throw, so a test can exercise the
     * fail-open path without an unreachable server.
     */
    unreachable?: boolean;
    /** Overridable clock, so TTL expiry is testable without waiting. */
    now?: () => number;
};

export type FakeCache = Cache & {
    /** Fail-open warnings recorded during the test. */
    readonly warnings: ReadonlyArray<{ operation: string; key?: string }>;
    /** Flips the unreachable flag mid-test. */
    setUnreachable(unreachable: boolean): void;
    /** Drops everything, including recorded warnings. */
    reset(): void;
    /** Number of live entries, for assertions about expiry. */
    size(): number;
};

type Entry = { value: unknown; expiresAt: number };

/**
 * In-memory `Cache`. Implements the same interface as the Upstash-backed
 * implementation, so fake and real are substitutable by construction: a change
 * to `Cache` breaks both or neither.
 */
export function createFakeCache(options: FakeCacheOptions = {}): FakeCache {
    const now = options.now ?? (() => Date.now());
    let unreachable = options.unreachable ?? false;
    const store = new Map<string, Entry>();
    const streams = new Map<string, ProgressEvent[]>();
    const warnings: Array<{ operation: string; key?: string }> = [];

    function assertTtl(ttlSeconds: TtlSeconds): number {
        if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
            throw new Error(
                `A TTL in whole seconds greater than zero is required; received ${String(ttlSeconds)}. There is no indefinite-write path.`,
            );
        }
        return Math.ceil(ttlSeconds);
    }

    /**
     * Mirrors the real implementation's fail-soft boundary: on an outage a read
     * becomes a miss and a write a no-op, and a warning is recorded. Fake and
     * real degrade the same way, or a test proves nothing about production.
     */
    function soft<T>(
        operation: string,
        key: string | undefined,
        fallback: T,
        run: () => T,
    ): T {
        if (unreachable) {
            warnings.push({ operation, key });
            return fallback;
        }
        return run();
    }

    function read(key: string): unknown {
        const entry = store.get(key);
        if (!entry) return null;
        if (entry.expiresAt <= now()) {
            store.delete(key);
            return null;
        }
        return entry.value;
    }

    function write(key: string, value: unknown, ttlSeconds: number): void {
        store.set(key, { value, expiresAt: now() + ttlSeconds * 1000 });
    }

    return {
        get warnings() {
            return warnings;
        },

        setUnreachable(next: boolean) {
            unreachable = next;
        },

        reset() {
            store.clear();
            streams.clear();
            warnings.length = 0;
            // Restores the constructed value, so an outage simulated in one test
            // cannot leak into the next.
            unreachable = options.unreachable ?? false;
        },

        size() {
            for (const [key, entry] of store) {
                if (entry.expiresAt <= now()) store.delete(key);
            }
            return store.size;
        },

        async get<T>(key: CacheKey): Promise<T | null> {
            return soft(
                "get",
                key,
                null,
                () => (read(key) as T | null) ?? null,
            );
        },

        async set<T>(key: CacheKey, value: T, ttlSeconds: TtlSeconds) {
            const ttl = assertTtl(ttlSeconds);
            soft("set", key, undefined, () => write(key, value, ttl));
        },

        async getOrSet<T>(
            key: CacheKey,
            ttlSeconds: TtlSeconds,
            compute: () => Promise<T>,
        ): Promise<T> {
            const ttl = assertTtl(ttlSeconds);
            const hit = soft<unknown>("getOrSet.read", key, null, () =>
                read(key),
            );
            if (hit !== null && hit !== undefined) return hit as T;
            const value = await compute();
            soft("getOrSet.write", key, undefined, () =>
                write(key, value, ttl),
            );
            return value;
        },

        async delete(key: CacheKey) {
            soft("delete", key, undefined, () => {
                store.delete(key);
            });
        },

        async rateLimit(
            key: RateLimitKey,
            { limit, windowSeconds }: RateLimitOptions,
        ): Promise<RateLimitResult> {
            const window = assertTtl(windowSeconds);
            if (unreachable) {
                // Fails open: the operation proceeds, unenforced, and says so.
                warnings.push({ operation: "rateLimit", key });
                return {
                    allowed: true,
                    remaining: limit,
                    limit,
                    resetAt: now() + window * 1000,
                    degraded: true,
                };
            }
            const existing = store.get(key);
            const live = existing !== undefined && existing.expiresAt > now();
            const count = live ? (existing.value as number) + 1 : 1;
            const expiresAt = live ? existing.expiresAt : now() + window * 1000;
            store.set(key, { value: count, expiresAt });
            return {
                allowed: count <= limit,
                remaining: Math.max(0, limit - count),
                limit,
                resetAt: expiresAt,
                degraded: false,
            };
        },

        async publishProgress(
            jobId: string,
            input: ProgressInput,
            ttlSeconds: TtlSeconds,
        ): Promise<ProgressEvent> {
            const ttl = assertTtl(ttlSeconds);
            const stream = streams.get(jobStreamKey(jobId)) ?? [];
            const event: ProgressEvent = {
                ...input,
                id: String(stream.length),
                jobId,
                at: now(),
            };
            return soft(
                "publishProgress",
                jobProgressKey(jobId),
                { ...event, id: "-1" },
                () => {
                    stream.push(event);
                    streams.set(jobStreamKey(jobId), stream);
                    write(jobProgressKey(jobId), event, ttl);
                    return event;
                },
            );
        },

        async readProgress(jobId: string): Promise<ProgressEvent | null> {
            return soft(
                "readProgress",
                jobProgressKey(jobId),
                null,
                () =>
                    (read(jobProgressKey(jobId)) as ProgressEvent | null) ??
                    null,
            );
        },

        async readProgressSince(
            jobId: string,
            afterId: string | null,
        ): Promise<ProgressEvent[]> {
            return soft("readProgressSince", jobStreamKey(jobId), [], () => {
                const stream = streams.get(jobStreamKey(jobId)) ?? [];
                const start = afterId === null ? 0 : Number(afterId) + 1;
                return stream.slice(start);
            });
        },

        /** Does not fail open; see the real implementation for why. */
        async claimIdempotency(key: JobKey, ttlSeconds: TtlSeconds) {
            if (unreachable) throw new Error("fake cache: unreachable");
            const ttl = assertTtl(ttlSeconds);
            if (read(key) !== null) return false;
            write(key, 1, ttl);
            return true;
        },

        async ping() {
            return !unreachable;
        },
    };
}
