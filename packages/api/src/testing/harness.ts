import { createFakeAi, type FakeAi } from "@bramble/ai";
import {
    createFakePayments,
    type FakePayments,
    type PaymentDelivery,
    type Session,
} from "@bramble/auth";
import { createFakeCache, type FakeCache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import { createTestDb } from "@bramble/db/testing";
import { createFakeEmail, type FakeEmail } from "@bramble/email";
import { createFakeStitcher, type FakeStitcher } from "@bramble/film/testing";
import {
    createFakeJobs,
    type FakeJobs,
    type FakeJobsOptions,
} from "@bramble/jobs";
import { createFakeStorage, type FakeStorage } from "@bramble/storage";

import type { Context } from "../context";
import { receivePayment, type PaymentOutcome } from "../payments";
import { appRouter, type AppRouter } from "../routers/index";

/**
 * The caller test harness.
 *
 * There is exactly **one** test seam in this codebase: the tRPC caller. Tests
 * construct a caller with a real test Postgres and the platform fakes, then
 * assert on what a user would observe.
 *
 * A test that asserts which internal function was called, or how many model
 * calls happened, is testing the wrong thing — it would break under a
 * refactor that left the behaviour identical. Assert on the caller's return
 * value, on the database, and on what reached storage.
 *
 * **This is the only way tests construct a context.** No test builds one by
 * hand: a hand-built context drifts from this one, and the day it drifts is
 * the day a test passes for a reason that is no longer true.
 */

export type HarnessOptions = {
    /** Null (the default) exercises the unauthenticated path. */
    session?: Session | null;
    /** Pinned so assertions on propagation are exact. */
    requestId?: string;
    /** Inline job handlers, so a test sees a job's effects without a runner. */
    jobHandlers?: FakeJobsOptions["handlers"];
    /** Overridable clock, so TTL expiry is testable without waiting. */
    now?: () => number;
};

export type Harness = {
    /** What a procedure receives. Every field is the interface, not a client. */
    context: Context;
    /** The seam. Call procedures through this, never directly. */
    caller: ReturnType<typeof appRouter.createCaller>;
    db: Database;
    cache: FakeCache;
    storage: FakeStorage;
    ai: FakeAi;
    jobs: FakeJobs;
    /**
     * The payment provider, faked (SM11): it hands out signed deliveries of
     * paid orders and refunds, for `deliverPayment`.
     */
    payments: FakePayments;
    /**
     * Delivers a provider event through the same entry point the real
     * webhook calls. Deliver one twice to test a repeat delivery.
     */
    deliverPayment(delivery: PaymentDelivery): Promise<PaymentOutcome>;
    /** Every message the code under test tried to send (W8). */
    email: FakeEmail;
    /**
     * The Film stitcher (FM6): records every clip and assemble a render
     * asked for, and can be told to answer a probe wrongly. Not on the
     * Context — no procedure stitches; the render job is handed it.
     */
    stitcher: FakeStitcher;
    /** Clears fake state between tests. The database is not touched. */
    reset(): void;
};

export const TEST_REQUEST_ID = "test-request-00000000";

export function createHarness(options: HarnessOptions = {}): Harness {
    const db = createTestDb({
        TEST_DATABASE_URL: process.env.TEST_DATABASE_URL,
        NEON_HTTP_PROXY_URL: process.env.NEON_HTTP_PROXY_URL,
    });

    const cache = createFakeCache({ now: options.now });
    const storage = createFakeStorage();
    const ai = createFakeAi({ storage });
    const jobs = createFakeJobs({ cache, handlers: options.jobHandlers });
    const payments = createFakePayments();
    const email = createFakeEmail();
    const stitcher = createFakeStitcher();

    const context: Context = {
        session: options.session ?? null,
        db,
        jobs,
        ai,
        storage,
        cache,
        email,
        payments,
        requestId: options.requestId ?? TEST_REQUEST_ID,
    };

    return {
        context,
        caller: appRouter.createCaller(context),
        db,
        cache,
        storage,
        ai,
        jobs,
        payments,
        deliverPayment: (delivery) => receivePayment(context, delivery),
        email,
        stitcher,
        reset() {
            cache.reset();
            storage.reset();
            ai.reset();
            jobs.reset();
            payments.reset();
            email.clear();
            stitcher.reset();
        },
    };
}

export type { AppRouter };
