# The test harness

There is exactly **one** test seam in this codebase: the tRPC caller.

```ts
const harness = createHarness();
const result = await harness.caller.platform.selfTest({ subject: "a kite" });
```

`createHarness()` assembles a `Context` from a real test Postgres plus the
fakes exported by `@bramble/cache`, `@bramble/storage`, `@bramble/ai` and
`@bramble/jobs`, and returns a caller bound to it.

## Rules

**The harness is the only way tests construct a context.** No test builds one
by hand. A hand-built context drifts from this one, and the day it drifts is
the day a test passes for a reason that is no longer true.

**Assert on what a user would observe** — the caller's return value, the
database, what reached storage. A test that asserts which internal function
was called, or how many model calls happened, is testing the wrong thing: it
breaks under a refactor that left the behaviour identical, which is the
opposite of what a test is for.

**The database is real.** Scoping, constraints and cascade deletes are the
things these tests exist to catch, and a mock catches none of them. Start it
with `pnpm test:db:up`; the schema is applied once per run by vitest's global
setup, which drops everything first — a suite that inherits rows from the last
run is a suite whose failures depend on what ran yesterday.

## What the fakes give you

|                   |                                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `harness.cache`   | `setUnreachable()` to simulate an outage, `warnings` to assert on fail-open                                                                                                                                   |
| `harness.storage` | `keys(bucket)` for layout, `signed` for signed-URL lifetimes                                                                                                                                                  |
| `harness.ai`      | `textCalls`, `imageCalls`, `speechCalls`, `records`; `stubText()`, `stubSpeech()`, `failNext()` and `failNextSpeech()` (the reader alone: a Page's words are in its moderation prompt before they are spoken) |
| `harness.jobs`    | `published`, `suppressed`, and `steps` for step granularity                                                                                                                                                   |

`harness.reset()` clears all of it between tests. The database is not touched.

## The reference test

[`reference.test.ts`](./reference.test.ts) is the pattern every later test
follows. **Copy it.** Getting that example right matters more than its
coverage, because every test after it inherits its shape.
