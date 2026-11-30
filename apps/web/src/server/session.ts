import { appRouter } from "@bramble/api/routers/index";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache as perRequest } from "react";

import { requestIdFrom } from "@/context";
import {
    ai,
    auth,
    cache,
    db,
    email,
    jobs,
    payments,
    storage,
} from "@/services";

export type AppSession = NonNullable<
    Awaited<ReturnType<typeof auth.api.getSession>>
>;

/**
 * The single auth gate for the signed-in surface. Every app route sits under
 * `app/(app)/layout.tsx`, which calls this; there is no second guard per page
 * to drift out of step with it, and no proxy.ts, so the redirect happens where
 * the session is actually read.
 *
 * Memoised per request, because the layout and the page it wraps both ask —
 * and that should cost one session lookup, not two.
 */
export const requireSession = perRequest(
    async (): Promise<AppSession> => {
        const session = await auth.api.getSession({ headers: await headers() });

        if (!session?.user) {
            redirect("/login");
        }

        return session;
    },
);

/**
 * A tRPC caller bound to the signed-in Guardian, for server components.
 * There is no prefetch/hydration helper in this app (see apps/web AGENTS.md),
 * so server-rendered data goes through the router the same way the HTTP
 * handler does — one code path, one set of permission checks.
 */
export async function createCaller(session: AppSession) {
    return appRouter.createCaller({
        session,
        db,
        jobs,
        ai,
        storage,
        cache,
        email,
        payments,
        requestId: requestIdFrom(await headers()),
    });
}
