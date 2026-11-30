import type { Context as ApiContext } from "@bramble/api/context";
import type { NextRequest } from "next/server";

import {
    ai,
    auth,
    cache,
    db,
    email,
    jobs,
    payments,
    storage,
} from "./services";

/** Inngest and Vercel both send one; falling back keeps local requests traceable. */
export const REQUEST_ID_HEADER = "x-request-id";

export function requestIdFrom(headers: Headers): string {
    return (
        headers.get(REQUEST_ID_HEADER) ??
        headers.get("x-vercel-id") ??
        crypto.randomUUID()
    );
}

export async function createContext(req: NextRequest): Promise<ApiContext> {
    const session = await auth.api.getSession({ headers: req.headers });

    return {
        session,
        db,
        jobs,
        ai,
        storage,
        cache,
        email,
        payments,
        // Generated once, at the context boundary. Everything downstream carries
        // it: job payloads, model call records, Sentry scopes.
        requestId: requestIdFrom(req.headers),
    };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
