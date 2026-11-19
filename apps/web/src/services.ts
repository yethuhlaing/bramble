import { createAi, overridesFromEnv } from "@cartoon/ai";
import { createAuth } from "@cartoon/auth";
import { createCache } from "@cartoon/cache";
import { createDb } from "@cartoon/db";
import {
    createInngestClient,
    createJobFunctions,
    createJobs,
} from "@cartoon/jobs";
import { createStorage } from "@cartoon/storage";

import { ENV } from "./env.server";
import { recordModelCall, tagRequest, warnDegraded } from "./observability";

/**
 * The application's single composition point.
 *
 * This is the one module that reads the generated `ENV` and constructs
 * clients. **No second wiring location exists.** Everything downstream — tRPC
 * procedures, route handlers, job functions — receives what it needs rather
 * than reaching for it.
 *
 * Shared packages do not get their own env schemas. They take explicit typed
 * config objects, which is what keeps them constructible from fakes in tests.
 */

const isDevelopment = ENV.NODE_ENV === "development";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);

export const cache = createCache(ENV, { onWarning: warnDegraded });

export const storage = createStorage(ENV);

export const ai = createAi(ENV, storage, {
    // Role bindings are overridable by environment, so a model changes without
    // a deploy.
    modelOverrides: overridesFromEnv({
        AI_MODEL_TEXT_BULK: ENV.AI_MODEL_TEXT_BULK,
        AI_MODEL_TEXT_QUALITY: ENV.AI_MODEL_TEXT_QUALITY,
        AI_MODEL_TEXT_GUARD: ENV.AI_MODEL_TEXT_GUARD,
        AI_MODEL_IMAGE_REFERENCE: ENV.AI_MODEL_IMAGE_REFERENCE,
        AI_MODEL_IMAGE_BULK: ENV.AI_MODEL_IMAGE_BULK,
    }),
    onCall: recordModelCall,
});

export const jobsConfig = {
    INNGEST_EVENT_KEY: ENV.INNGEST_EVENT_KEY,
    INNGEST_SIGNING_KEY: ENV.INNGEST_SIGNING_KEY,
    INNGEST_CONCURRENCY_LIMIT: ENV.INNGEST_CONCURRENCY_LIMIT ?? 4,
    // Signature verification is mandatory everywhere else. This flag is
    // derived from NODE_ENV and nothing else.
    INNGEST_ALLOW_UNSIGNED: isDevelopment,
} as const;

export const inngest = createInngestClient(jobsConfig, {
    isDev: isDevelopment,
});

export const jobs = createJobs(inngest, cache, { isDev: isDevelopment });

export const jobFunctions = createJobFunctions(inngest, cache, jobsConfig, {
    // The request identifier arrives on the event payload, so a failure in a
    // job is attributable to the user action that caused it.
    onRun: tagRequest,
});
