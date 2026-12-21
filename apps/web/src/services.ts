import {
    AI_CONCURRENCY,
    createAi,
    JOB_CONCURRENCY_LIMIT,
} from "@bramble/ai";
import { runEditStory } from "@bramble/api/jobs/editStory";
import { runGenerateFilm } from "@bramble/api/jobs/generateFilm";
import { runGenerateStory } from "@bramble/api/jobs/generateStory";
import { runReadAlong } from "@bramble/api/jobs/readAlong";
import { runRenderEditions } from "@bramble/api/jobs/renderEditions";
import { runRenderFilm } from "@bramble/api/jobs/renderFilm";
import { createAuth, createPayments, hasGoogleOAuth } from "@bramble/auth";
import { createCache } from "@bramble/cache";
import { createDb } from "@bramble/db";
import { createEmail } from "@bramble/email";
import { createStitcher } from "@bramble/film";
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

/**
 * The payment provider (SM11): verifies the events Polar delivers to the
 * webhook route, which turns them into Credit ledger writes. Nobody asks
 * it who has paid: the ledger says (SM12).
 */
export const payments = createPayments(ENV);

export const cache = createCache(ENV, { onWarning: warnDegraded });

export const storage = createStorage(ENV);

/**
 * Outbound mail (W8). With no `RESEND_API_KEY` this is a sender that records
 * and drops, so local development needs no mail account and nothing has to
 * branch on whether mail is configured.
 */
export const email = createEmail(ENV);

// `ENV` carries every provider key the package's `AiConfig` names — Google
// for text, fal for images, ElevenLabs for speech — and the type check is
// what keeps the schema and the package in step.
export const ai = createAi(ENV, storage, {
    onCall: recordModelCall,
});

export const jobsConfig = {
    INNGEST_EVENT_KEY: ENV.INNGEST_EVENT_KEY,
    INNGEST_SIGNING_KEY: ENV.INNGEST_SIGNING_KEY,
    INNGEST_CONCURRENCY_LIMIT: JOB_CONCURRENCY_LIMIT,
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
            AI_CONCURRENCY,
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
        return runEditStory({ db, ai, cache, storage }, event.data, step, AI_CONCURRENCY);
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

/**
 * Film generation (FM5, ADR 0013): the same generation as a Book's, then
 * a frame and a Narration per Page, then the render is published. Speech
 * calls share the text ceiling; frame baking, which is this machine's own
 * work, shares the image one. A Film that fails here is emailed about
 * (FM7); a made one is emailed about by the render.
 */
const generateFilm = inngest.createFunction(
    {
        id: "film-generate",
        name: "Generate a Film's Pages, frames and Narration",
        concurrency: { limit: jobsConfig.INNGEST_CONCURRENCY_LIMIT },
        triggers: [EVENTS["film/generate"]],
    },
    ({ event, step }) => {
        tagRequest(event.data.requestId);
        return runGenerateFilm(
            {
                db,
                ai,
                cache,
                storage,
                jobs,
                notify: { email, baseUrl: ENV.BETTER_AUTH_URL },
            },
            event.data,
            step,
            AI_CONCURRENCY,
        );
    },
);

/**
 * The ffmpeg stitcher (FM2, ADR 0013), on the `ffmpeg-static` binary. One
 * process per call, each bounded to one clip or one assemble.
 */
const stitcher = createStitcher();

/**
 * The Film render (FM6, ADR 0013): a clip per Page, one assemble, one
 * check, one stored `film` row, then the "ready" or "did not come out"
 * email (FM7). Clips are this machine's work, like frames, so they share
 * the image ceiling.
 */
const renderFilm = inngest.createFunction(
    {
        id: "film-render",
        name: "Render a Film from its frames and Narration",
        concurrency: { limit: jobsConfig.INNGEST_CONCURRENCY_LIMIT },
        triggers: [EVENTS["film/render"]],
    },
    ({ event, step }) => {
        tagRequest(event.data.requestId);
        return runRenderFilm(
            {
                db,
                storage,
                cache,
                stitcher,
                notify: { email, baseUrl: ENV.BETTER_AUTH_URL },
            },
            event.data,
            step,
            AI_CONCURRENCY.image,
        );
    },
);

/**
 * The Read-Along (SM7, ADR 0014): a finalised Book read aloud, in the Voice
 * the Guardian asked for — a frame and a Narration per Page, then the same
 * stitch a Film's Pages go through. Frames and clips are this machine's
 * work, so the Read-Along shares the image ceiling.
 */
const readAlong = inngest.createFunction(
    {
        id: "book-read-along",
        name: "Make a Book's Read-Along in one Voice",
        concurrency: { limit: jobsConfig.INNGEST_CONCURRENCY_LIMIT },
        triggers: [EVENTS["book/read-along"]],
    },
    ({ event, step }) => {
        tagRequest(event.data.requestId);
        return runReadAlong(
            { db, ai, cache, storage, stitcher },
            event.data,
            step,
            AI_CONCURRENCY.image,
        );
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
    generateFilm,
    renderFilm,
    readAlong,
];
