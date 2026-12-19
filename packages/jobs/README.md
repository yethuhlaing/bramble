# `@bramble/jobs`

Inngest behind a typed event registry. Story generation is minutes of model
calls and cannot run inside a request.

The factory takes an explicit typed config object plus an already-constructed
`Cache`. This package never reads `process.env`.

## The step granularity rule

**Inngest executes each step as a separate invocation of our own Vercel
function. A step is therefore bounded by the function timeout, so one unit of
expensive work is one step. Never iterate expensive work inside a single
step.**

```ts
// WRONG — one long step, dies on the function timeout
await step.run("art", async () => {
    for (const p of pages) await gen(p);
});

// RIGHT — N independent steps, each retried alone
await Promise.all(pages.map((p) => step.run(`art-${p.id}`, () => gen(p))));
```

This is load-bearing for the whole product. Per-step retry granularity is what
later makes single-item regeneration a **free capability rather than a
feature**: a story whose page 7 illustration failed has six memoised steps and
one to redo, and the code that redoes it is the code that did it the first
time.

`fanOut` is that shape with the ceiling attached:

```ts
await fanOut(
    step,
    pages,
    {
        concurrency: config.INNGEST_CONCURRENCY_LIMIT,
        stepId: (p) => `art-${p.id}`,
    },
    (page) => generateIllustration(page),
);
```

### The ceiling is passed in, not hard-coded here

`INNGEST_CONCURRENCY_LIMIT` must sit below **both** the provider rate limit
and the Inngest plan's concurrent-step allowance. Both move without any code
in this package changing — the Hobby plan allows 5 concurrent steps and Pro
100, as of November 2026, and those numbers are worth re-checking against the
account's billing page rather than trusted from here. So this package takes
the value in `JobsConfig`; the application sets it from
`JOB_CONCURRENCY_LIMIT` in `packages/ai/src/limits.ts`, where every
concurrency ceiling is tuned.

## Events

One typed registry, in `events.ts`. `publish` accepts only a registered name
with its declared payload type, so an unregistered or misshapen event is a
compile error — and the schema validates at publish, so a bad payload fails
there rather than inside a step minutes later.

```ts
await jobs.publish(
    "platform/progress.demo",
    { jobId, steps: 5 },
    { requestId, idempotencyKey: `demo:${jobId}` },
);
```

Every payload carries a `requestId`. A compile-time guard in `events.ts`
rejects a registry entry without one: that single identifier is what links a
user action to its background work and its provider calls.

## Idempotency

Caller-supplied. `publish` takes an optional `idempotencyKey`, and a duplicate
key inside the window is a **no-op** returning `published: false`. Keys live
in `@bramble/cache` under `job:idem:`.

Caller-supplied rather than derived, because only the caller knows what makes
two submissions the same submission.

## The job endpoint

The endpoint is a route in the web application, authenticated by Inngest's
request signature. **Signature verification is mandatory in every environment
except local development** — an unsigned job endpoint lets anyone run our
functions, at our expense, against our database.

`serveGuard(config)` enforces this: it throws when `INNGEST_SIGNING_KEY` is
missing and `INNGEST_ALLOW_UNSIGNED` is not set. The application derives that
flag from `NODE_ENV` and nothing else.

## Testing

`createFakeJobs({ cache, handlers })` implements the same `Jobs` interface. It
records `published` and `suppressed` events, runs handlers inline, and exposes
`steps` so a test can assert on step granularity directly — a job that
iterated expensive work inside one step shows up as one step id instead of N.

Idempotency goes through the same `Cache` the real implementation uses, so
tests exercise the real claim semantics rather than a second copy of them.

Tests get the fake through the harness in `@bramble/api/testing`.
