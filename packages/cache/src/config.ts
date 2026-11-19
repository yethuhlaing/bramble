/**
 * Explicit, typed configuration for the cache package.
 *
 * This package never reads `process.env` and never imports the application's
 * generated `ENV`. The owning application passes config in at its single
 * composition point.
 */
export type CacheConfig = {
    UPSTASH_REDIS_REST_URL: string;
    UPSTASH_REDIS_REST_TOKEN: string;
};
