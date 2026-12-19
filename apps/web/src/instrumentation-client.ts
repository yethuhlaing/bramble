import * as Sentry from "@sentry/nextjs";
import posthog from "posthog-js";

import { ENV } from "./env";

/**
 * Browser-side error tracking and product analytics.
 *
 * Funnel measurement is a P0 requirement, and retrofitting analytics is
 * harder than including it — which is why this is in the foundation rather
 * than in a later ticket. The funnel *events* are not defined here: those
 * come with the features being measured.
 */

if (ENV.NEXT_PUBLIC_SENTRY_DSN) {
    Sentry.init({
        dsn: ENV.NEXT_PUBLIC_SENTRY_DSN,
        environment: ENV.NODE_ENV,
        tracesSampleRate: ENV.NODE_ENV === "production" ? 0.1 : 1,
        // Sentry 11 does not send PII unless asked. Nothing here asks: no child's
        // name, photograph or story text may reach an observability vendor.
    });
}

if (ENV.BRAMBLE_PUBLIC_POSTHOG_PROJECT_TOKEN) {
    posthog.init(ENV.BRAMBLE_PUBLIC_POSTHOG_PROJECT_TOKEN, {
        api_host: ENV.BRAMBLE_PUBLIC_POSTHOG_HOST,
        capture_pageview: "history_change",
        // No child's name, photograph or story text ever reaches an analytics
        // vendor. Autocapture would send form values and element text verbatim.
        autocapture: false,
        disable_session_recording: true,
    });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
