# `@cartoon/cache`

Upstash Redis behind a `Cache` interface covering three key namespaces.
**Nothing outside this package imports an Upstash client.**

```ts
import { createCache, cacheKey } from "@cartoon/cache";

const cache = createCache({
    UPSTASH_REDIS_REST_URL: "...",
    UPSTASH_REDIS_REST_TOKEN: "...",
});

await cache.set(cacheKey("reading-level", childId), level, 3600);
```

The factory takes an explicit typed config object. This package never reads
`process.env` and never imports the application's generated `ENV`; the owning
application passes config in at its single composition point.

## The two rules

### Every write requires an explicit TTL

`set`, `getOrSet`, `publishProgress` and `claimIdempotency` all take a TTL in
seconds as a required positional argument. There is no indefinite-write path
and no default TTL a caller can forget to override. A TTL of zero or less
throws.

This is deliberate. A default TTL is a TTL nobody chooses, and the entries
that outlive their usefulness are exactly the ones nobody thought about.

### Rate limiting fails open

If Redis is unreachable, `rateLimit` **allows the operation** and returns
`degraded: true` alongside a warning on the configured sink. A cache outage
must not become a full outage.

Callers that care can inspect `degraded` — but the default behaviour is to
proceed. Pass `onWarning` to route these into Sentry; the default is
`console.warn`, and this package takes no observability dependency of its own.

## Namespaces

| Namespace | Use                               | TTL                          |
| --------- | --------------------------------- | ---------------------------- |
| `cache:`  | Computed values                   | Explicit per call, mandatory |
| `rl:`     | Rate limit counters               | Window length                |
| `job:`    | Job progress and idempotency keys | Job lifetime plus margin     |

## Keys are built, never concatenated

Key types are branded, so a plain string is not assignable to one. The only
way to produce a `CacheKey` is `cacheKey(...)`, and namespacing is applied
inside the builder. Call sites cannot forget a prefix, because they cannot
write one.

```ts
cacheKey("reading-level", childId); // cache:reading-level:<id>
rateLimitKey("story.generate", userId); // rl:story.generate:<id>
jobProgressKey(jobId); // job:progress:<id>
jobIdempotencyKey("story.generate", key); // job:idem:story.generate:<key>
```

`parseKey` reverses any of them.

## Progress

`publishProgress` is called **once per state transition** by the job, not once
per client tick. It writes a snapshot (for a client connecting mid-job) and
appends to a per-job event list (for a client resuming from a cursor).

Upstash's REST API supports neither pub/sub nor blocking reads, so the SSE
reader in the web application polls `readProgressSince` with a cursor and
backs off while a job is quiet. One reader serves every browser tab watching
the same job; see `@cartoon/api`'s progress hub.

The free tier's allowance of **500,000 commands per month** (verified against
Upstash's pricing page, November 2026) is a real design constraint, and it is
why progress is pushed over SSE rather than polled by the browser. The
fixed-window rate limiter runs as a single `EVAL`, not `INCR` + `TTL` +
`EXPIRE`, for the same reason.

## Testing

`createFakeCache()` implements the same `Cache` interface in memory, so fake
and real are substitutable by construction — a change to `Cache` breaks both
or neither. It adds `setUnreachable()` for exercising the fail-open path,
`warnings` for asserting on it, and an injectable clock so TTL expiry is
testable without waiting.

Tests get the fake through the harness in `@cartoon/api/testing`, not by
constructing it directly.
