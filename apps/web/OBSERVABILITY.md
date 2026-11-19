# Observability

Error tracking, product analytics, request tracing and health, wired at the
application's composition point. The platform packages take **no**
observability dependency of their own: they emit records and warnings to
callbacks, and the wiring lives in `src/observability.ts`. That is what keeps
them testable without a Sentry stub.

A missing DSN or project key disables that sink rather than failing the boot,
so local development needs no accounts.

## One identifier, end to end

`requestId` is generated once, at the tRPC context boundary
(`src/context.ts`), from an inbound `x-request-id`, Vercel's `x-vercel-id`, or
a fresh UUID.

From there it travels:

| Where        | How                                                              |
| ------------ | ---------------------------------------------------------------- |
| The response | `x-request-id` header                                            |
| Sentry       | `request_id` tag, set in the tRPC route                          |
| Model calls  | `ModelCallRecord.requestId`, on every provider call              |
| Job events   | A `requestId` field on **every** registered event payload        |
| Job runs     | `onRun` re-tags the Sentry scope inside the job's own invocation |

**A failure in a job function is therefore attributable to the request that
triggered it, via the request identifier alone** — which matters because a job
runs in a separate invocation, minutes after the click that caused it, with
nothing else in common.

`@cartoon/jobs` makes the event field structural: a compile-time guard in
`events.ts` rejects a registry entry whose payload lacks `requestId`. A chain
that depends on everyone remembering is a chain that breaks.

## Health

`GET /api/health` reports database, cache and storage **independently**.

```json
{
    "requestId": "…",
    "ok": false,
    "dependencies": { "database": true, "cache": false, "storage": true }
}
```

It returns 503 when any dependency is unreachable. One boolean would turn "R2
is down" into "something is down", and the next step would be reading logs —
which is the thing this endpoint exists to avoid.

It runs through `appRouter.platform.health` rather than probing clients
directly, so the endpoint and its test exercise the same code.

## Progress over SSE

`GET /api/progress/[jobId]` streams a job's transitions as server-sent events.

Jobs call `cache.publishProgress` **once per state transition**. The browser
never polls: a two-second client tick would spend hundreds of cache commands
per job, and the Upstash free tier's 500,000 commands/month is a real
constraint.

Upstash's REST API supports neither pub/sub nor blocking reads, so something
has to poll. `src/progress-hub.ts` is what keeps that from multiplying:

- **One reader per job**, shared by every connection watching it. Two tabs
  cost what one tab costs. Vercel Fluid Compute keeps concurrent requests in
  one instance, which is what makes a shared in-process reader work.
- **Backs off while quiet**, up to 8 seconds.
- **Stops on the terminal event**, so a finished job costs nothing.
- **Replays on connect**, so a reconnecting client is not stuck at whatever
  it last saw.

Demonstrated end to end in `src/progress-hub.test.ts`, against the real job
body rather than a reimplementation of it.

## Analytics

PostHog, server-side (`posthog-node`) and in the browser
(`instrumentation-client.ts`). Funnel measurement is a P0 requirement and
retrofitting analytics is harder than including it, which is why the wiring is
here rather than in a later ticket.

**Defining the funnel events is not.** Those come with the features being
measured, so they can be named for what they actually measure.

Two settings are deliberate and should not be relaxed casually:

- `autocapture: false` — autocapture sends form values and element text
  verbatim, which here would mean a child's name.
- `disable_session_recording: true` — same reason, with pictures.

Sentry 11 does not send PII unless asked, and nothing here asks. No child's
name, photograph or story text may reach an observability vendor.
