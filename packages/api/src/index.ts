import { AiError, type FailureKind } from "@bramble/ai";
import { initTRPC, TRPCError } from "@trpc/server";

import type { Context } from "./context";
import { describeFailure, logFailure } from "./failure";

export const t = initTRPC.context<Context>().create();

export const router = t.router;

/** The HTTP-shaped half of a provider failure. */
const CODE: Record<FailureKind, TRPCError["code"]> = {
    timeout: "TIMEOUT",
    rate_limit: "TOO_MANY_REQUESTS",
    server_error: "BAD_GATEWAY",
    quota_exhausted: "SERVICE_UNAVAILABLE",
    auth: "SERVICE_UNAVAILABLE",
    content_refusal: "BAD_REQUEST",
    invalid_request: "INTERNAL_SERVER_ERROR",
    unknown: "INTERNAL_SERVER_ERROR",
};

/**
 * A provider failure that escapes a procedure becomes a typed tRPC error
 * carrying a caller-facing message. Without this, tRPC forwards the
 * provider's own message — "Your prepayment credits are depleted" — straight
 * to the browser. The provider's words go to the log instead.
 */
const translateAiFailures = t.middleware(async ({ next, path }) => {
    const result = await next();
    if (result.ok) return result;

    const cause = result.error.cause;
    if (!(cause instanceof AiError)) return result;

    const failure = describeFailure(cause);
    logFailure("trpc", { path }, failure);
    throw new TRPCError({
        code: CODE[cause.kind],
        message: failure.reason,
        cause,
    });
});

export const publicProcedure = t.procedure.use(translateAiFailures);

export const protectedProcedure = publicProcedure.use(({ ctx, next }) => {
    if (!ctx.session) {
        throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "Authentication required",
            cause: "No session",
        });
    }
    return next({
        ctx: {
            ...ctx,
            session: ctx.session,
        },
    });
});
