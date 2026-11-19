import { Redis } from "@upstash/redis";

import type { CacheConfig } from "./config";
import {
    jobProgressKey,
    jobStreamKey,
    type CacheKey,
    type JobKey,
    type RateLimitKey,
} from "./keys";
import type {
    Cache,
    CacheWarningSink,
    ProgressEvent,
    ProgressInput,
    RateLimitOptions,
    RateLimitResult,
    TtlSeconds,
} from "./types";

export type CreateCacheOptions = {
    /** Where fail-open warnings go. Defaults to `console.warn`. */
    onWarning?: CacheWarningSink;
};

/**
 * Increments a fixed-window counter and ensures the window TTL, in one
 * round trip. Three separate commands here would triple this package's share
 * of the monthly command allowance.
 */
const RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return {count, redis.call('TTL', KEYS[1])}
`;

function assertTtl(ttlSeconds: TtlSeconds): number {
    if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
        throw new Error(
            `A TTL in whole seconds greater than zero is required; received ${String(ttlSeconds)}. There is no indefinite-write path.`,
        );
    }
    return Math.ceil(ttlSeconds);
}

export function createCache(
    config: CacheConfig,
    options: CreateCacheOptions = {},
): Cache {
    const redis = new Redis({
        url: config.UPSTASH_REDIS_REST_URL,
        token: config.UPSTASH_REDIS_REST_TOKEN,
    });

    const warn: CacheWarningSink =
        options.onWarning ??
        ((warning) => {
            console.warn("[cache] degraded", warning);
        });

    async function appendProgress(
        jobId: string,
        input: ProgressInput,
        ttlSeconds: TtlSeconds,
    ): Promise<ProgressEvent> {
        const ttl = assertTtl(ttlSeconds);
        const stream = jobStreamKey(jobId);
        const snapshot = jobProgressKey(jobId);
        const body = { ...input, jobId, at: Date.now() };

        // The list length after the push is the event's ordinal, which doubles as
        // a cursor the SSE reader can resume from.
        const length = await redis.rpush(stream, body);
        const event: ProgressEvent = { ...body, id: String(length - 1) };

        const pipeline = redis.pipeline();
        pipeline.expire(stream, ttl);
        pipeline.set(snapshot, event, { ex: ttl });
        await pipeline.exec();

        return event;
    }

    /**
     * Runs a cache operation, and on failure records a warning and returns the
     * fallback instead of throwing. **A cache outage must not become a full
     * outage**, and every operation wrapped here has a legal degraded answer: a
     * read becomes a miss, a write becomes a no-op.
     */
    async function soft<T>(
        operation: string,
        key: string | undefined,
        fallback: T,
        run: () => Promise<T>,
    ): Promise<T> {
        try {
            return await run();
        } catch (cause) {
            warn({ operation, key, cause });
            return fallback;
        }
    }

    return {
        async get<T>(key: CacheKey): Promise<T | null> {
            return soft(
                "get",
                key,
                null,
                async () => (await redis.get<T>(key)) ?? null,
            );
        },

        async set<T>(key: CacheKey, value: T, ttlSeconds: TtlSeconds) {
            const ttl = assertTtl(ttlSeconds);
            await soft("set", key, undefined, async () => {
                await redis.set(key, value, { ex: ttl });
            });
        },

        async getOrSet<T>(
            key: CacheKey,
            ttlSeconds: TtlSeconds,
            compute: () => Promise<T>,
        ): Promise<T> {
            const ttl = assertTtl(ttlSeconds);
            const hit = await soft<T | null>(
                "getOrSet.read",
                key,
                null,
                async () => (await redis.get<T>(key)) ?? null,
            );
            if (hit !== null && hit !== undefined) return hit;

            // The value is still computed and still returned when the cache is
            // gone; only the write is skipped.
            const value = await compute();
            await soft("getOrSet.write", key, undefined, async () => {
                await redis.set(key, value, { ex: ttl });
            });
            return value;
        },

        async delete(key: CacheKey) {
            await soft("delete", key, undefined, async () => {
                await redis.del(key);
            });
        },

        async rateLimit(
            key: RateLimitKey,
            { limit, windowSeconds }: RateLimitOptions,
        ): Promise<RateLimitResult> {
            const window = assertTtl(windowSeconds);
            try {
                const [count, ttl] = await redis.eval<
                    [number],
                    [number, number]
                >(RATE_LIMIT_SCRIPT, [key], [window]);
                const resetSeconds = ttl > 0 ? ttl : window;
                return {
                    allowed: count <= limit,
                    remaining: Math.max(0, limit - count),
                    limit,
                    resetAt: Date.now() + resetSeconds * 1000,
                    degraded: false,
                };
            } catch (cause) {
                // Fail open. A cache outage must not become a full outage.
                warn({ operation: "rateLimit", key, cause });
                return {
                    allowed: true,
                    remaining: limit,
                    limit,
                    resetAt: Date.now() + window * 1000,
                    degraded: true,
                };
            }
        },

        async publishProgress(
            jobId: string,
            event: ProgressInput,
            ttlSeconds: TtlSeconds,
        ): Promise<ProgressEvent> {
            // Progress is a nicety. Losing an update degrades a progress bar; it
            // must not fail the job that was reporting it.
            return soft(
                "publishProgress",
                jobProgressKey(jobId),
                { ...event, id: "-1", jobId, at: Date.now() },
                () => appendProgress(jobId, event, ttlSeconds),
            );
        },

        async readProgress(jobId: string): Promise<ProgressEvent | null> {
            return soft(
                "readProgress",
                jobProgressKey(jobId),
                null,
                async () =>
                    (await redis.get<ProgressEvent>(jobProgressKey(jobId))) ??
                    null,
            );
        },

        async readProgressSince(
            jobId: string,
            afterId: string | null,
        ): Promise<ProgressEvent[]> {
            return soft(
                "readProgressSince",
                jobStreamKey(jobId),
                [],
                async () => {
                    const start = afterId === null ? 0 : Number(afterId) + 1;
                    const raw = await redis.lrange<Omit<ProgressEvent, "id">>(
                        jobStreamKey(jobId),
                        start,
                        -1,
                    );
                    return raw.map((event, index) => ({
                        ...event,
                        id: String(start + index),
                    }));
                },
            );
        },

        /**
         * **Does not fail open.** Every other operation here degrades to a miss or
         * a no-op, but an idempotency claim that defaulted to "yours" during an
         * outage would let duplicate expensive work through — minutes of model
         * calls, charged twice. The error reaches the caller, who can retry.
         */
        async claimIdempotency(key: JobKey, ttlSeconds: TtlSeconds) {
            const result = await redis.set(key, 1, {
                ex: assertTtl(ttlSeconds),
                nx: true,
            });
            return result === "OK";
        },

        async ping(): Promise<boolean> {
            try {
                await redis.ping();
                return true;
            } catch (cause) {
                warn({ operation: "ping", cause });
                return false;
            }
        },
    };
}
