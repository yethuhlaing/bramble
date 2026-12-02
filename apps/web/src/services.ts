import { createAi, overridesFromEnv } from "@bramble/ai";
import { runEditStory } from "@bramble/api/jobs/editStory";
import { runGenerateStory } from "@bramble/api/jobs/generateStory";
import { runRenderEditions } from "@bramble/api/jobs/renderEditions";
import { createAuth, createPayments, hasGoogleOAuth } from "@bramble/auth";
import { createCache } from "@bramble/cache";
import { createDb } from "@bramble/db";
import { createEmail } from "@bramble/email";
import {
    createInngestClient,
    createJobFunctions,
    createJobs,
    EVENTS,
} from "@bramble/jobs";
import { createStorage } from "@bramble/storage";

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

/**
 * Whether the Google button should be drawn. Derived here, with every other
 * env read, so the sign-in pages never touch `ENV` themselves.
 */
export const googleEnabled = hasGoogleOAuth(ENV);

/** Payment state is read from Polar per request, never stored here (S12). */
export const payments = createPayments(ENV);

export const cache = createCache(ENV, { onWarning: warnDegraded });

export const storage = createStorage(ENV);

/**
 * Outbound mail (W8). With no `RESEND_API_KEY` this is a sender that records
 * and drops, so local development needs no mail account and nothing has to
 * branch on whether mail is configured.
 */
export const email = createEmail(ENV);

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
    AI_TEXT_CONCURRENCY: ENV.AI_TEXT_CONCURRENCY ?? 8,
    AI_IMAGE_CONCURRENCY: ENV.AI_IMAGE_CONCURRENCY ?? 8,
    // Signature verification is mandatory everywhere else. This flag is
    // derived from NODE_ENV and nothing else.
    INNGEST_ALLOW_UNSIGNED: isDevelopment,
} as const;

export const inngest = createInngestClient(jobsConfig, {
    isDev: isDevelopment,
});

export const jobs = createJobs(inngest, cache, { isDev: isDevelopment });

/**
 * Story generation (S4). Defined here rather than in @bramble/jobs because
 * the body needs the database and the model, which `createJobFunctions`
 * does not carry; the body itself lives in @bramble/api so the test fake
 * runs the same code inline.
 */
const generateStory = inngest.createFunction(
    {
        id: "story-generate",
        name: "Generate a Story's Pages",
        concurrency: { limit: jobsConfig.INNGEST_CONCURRENCY_LIMIT },
        triggers: [EVENTS["story/generate"]],
    },
    ({ event, step }) => {
        tagRequest(event.data.requestId);
        return runGenerateStory(
            {
                db,
                ai,
                cache,
                storage,
                // W8: the "your story is ready" email, and where its link
                // points. The job swallows its own mail failures.
                notify: { email, baseUrl: ENV.BETTER_AUTH_URL },
            },
            event.data,
            step,
            {
                text: jobsConfig.AI_TEXT_CONCURRENCY,
                image: jobsConfig.AI_IMAGE_CONCURRENCY,
            },
        );
    },
);

/**
 * An editing turn's actions (ADR 0012), carried out through the same writer
 * and illustrator generation uses, under the same two ceilings.
 */
const editStory = inngest.createFunction(
    {
        id: "story-edit",
        name: "Carry out a Story edit",
        concurrency: { limit: jobsConfig.INNGEST_CONCURRENCY_LIMIT },
        triggers: [EVENTS["story/edit"]],
    },
    ({ event, step }) => {
        tagRequest(event.data.requestId);
        return runEditStory({ db, ai, cache, storage }, event.data, step, {
            text: jobsConfig.AI_TEXT_CONCURRENCY,
            image: jobsConfig.AI_IMAGE_CONCURRENCY,
        });
    },
);

/**
 * Editions at Finalise (S11, ADR 0012): the web Edition and the screen PDF,
 * rendered as two parallel steps the moment a Book exists.
 */
const renderEditions = inngest.createFunction(
    {
        id: "book-render-editions",
        name: "Render a Book's Editions",
        concurrency: { limit: jobsConfig.INNGEST_CONCURRENCY_LIMIT },
        triggers: [EVENTS["book/render-editions"]],
    },
    ({ event, step }) => {
        tagRequest(event.data.requestId);
        return runRenderEditions({ db, storage, cache }, event.data, step);
    },
);

export const jobFunctions = [
    ...createJobFunctions(inngest, cache, jobsConfig, {
        // The request identifier arrives on the event payload, so a failure in
        // a job is attributable to the user action that caused it.
        onRun: tagRequest,
    }),
    generateStory,
    editStory,
    renderEditions,
];
