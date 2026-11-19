import * as Sentry from "@sentry/nextjs";

import { ENV } from "./env.server";

/**
 * Error tracking for the server runtimes.
 *
 * Next.js calls `register` once per runtime, and the job functions run in the
 * same Node runtime as the rest of the server — so initialising here covers
 * both the web application and the job endpoint.
 *
 * A missing DSN disables the sink rather than failing the boot, so local
 * development needs no Sentry account.
 */
export async function register(): Promise<void> {
    if (!ENV.SENTRY_DSN) return;

    Sentry.init({
        dsn: ENV.SENTRY_DSN,
        environment: ENV.NODE_ENV,
        // Sampled: a story generation is minutes of spans, and full capture would
        // cost more than it tells us.
        tracesSampleRate: ENV.NODE_ENV === "production" ? 0.1 : 1,
        // Sentry 11 does not send PII unless asked. Nothing here asks: no child's
        // name, photograph or story text may reach an observability vendor.
    });
}

export const onRequestError = Sentry.captureRequestError;
