# `@cartoon/api`

The tRPC router, and the `Context` type that is the dependency contract for
the entire API surface.

## Procedures receive services from the context

```ts
export const appRouter = router({
  something: protectedProcedure.mutation(async ({ ctx }) => {
    await ctx.jobs.publish("…", { … }, { requestId: ctx.requestId });
  }),
});
```

**A procedure that imports a service module directly is a defect.**

```ts
// WRONG — unreachable from a test, and the seam is gone
import { jobs } from "../../../apps/web/src/services";

// RIGHT
async ({ ctx }) => ctx.jobs.publish(…)
```

It cannot be tested, because a test has no way to substitute the import. And
it breaks the seam: the context is the _only_ place the test suite binds to,
so a service that arrives by any other route is invisible to it. The failure
mode is quiet — the procedure works in production and is simply untestable —
which is why it needs saying rather than catching.

Every field on `Context` is an **interface**, never a concrete client. Each
platform package exports its interface alongside its factory, and the
factory's return type satisfies it. That is what lets the harness construct a
context from fakes alone.

## The request identifier

`ctx.requestId` is generated once, at the context boundary. It is carried onto
every published job event payload and every model call record, so one
identifier links a user action to its background work and its provider calls.
A failure inside a job function — a separate invocation, minutes later — is
attributable to the request that triggered it by that identifier alone.

## Composition

Services are constructed at the application's single composition point,
`apps/web/src/services.ts`: the one module that reads the generated `ENV`.
**No second wiring location exists.** Shared packages take explicit typed
config objects and never read `process.env` themselves.

## Testing

`@cartoon/api/testing` assembles a `Context` from a real test Postgres plus
the fakes exported by the platform packages, and returns a caller. It is the
only way tests construct a context. See `src/testing/README` and the
reference test.
