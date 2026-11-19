import type { Cache } from "@bramble/cache";
import type { Inngest } from "inngest";

import type { JobsConfig } from "./config";
import { EVENTS, type EventPayload } from "./events";
import { fanOut, type StepRunner } from "./steps";

/** Job progress outlives the run by enough margin for a client to reconnect. */
const PROGRESS_TTL_SECONDS = 60 * 60;

/**
 * A trivial job, here to demonstrate the progress channel end to end.
 *
 * It is also the worked example of the step granularity rule: each unit is
 * its own step, and the fan-out carries an explicit ceiling.
 *
 * The body is separate from the Inngest function so the fake runs **this**
 * code inline rather than a second copy of it. A test that exercised a
 * reimplementation of the job would prove nothing about the job.
 */
export async function runProgressDemo(
    cache: Cache,
    payload: EventPayload<"platform/progress.demo">,
    step: StepRunner,
    concurrency: number,
): Promise<{ jobId: string; requestId: string; steps: number }> {
    const { jobId, steps, requestId } = payload;
    const units = Array.from({ length: steps }, (_, index) => index);

    await step.run("start", () =>
        cache.publishProgress(
            jobId,
            { state: "started", ratio: 0, terminal: false },
            PROGRESS_TTL_SECONDS,
        ),
    );

    // One unit of work per step. Never a loop inside one step.
    await fanOut(
        step,
        units,
        { concurrency, stepId: (unit) => `unit-${unit}` },
        async (unit) => {
            await cache.publishProgress(
                jobId,
                {
                    state: "working",
                    ratio: (unit + 1) / steps,
                    message: `unit ${unit + 1} of ${steps}`,
                    terminal: false,
                },
                PROGRESS_TTL_SECONDS,
            );
            return unit;
        },
    );

    await step.run("finish", () =>
        cache.publishProgress(
            jobId,
            { state: "completed", ratio: 1, terminal: true },
            PROGRESS_TTL_SECONDS,
        ),
    );

    return { jobId, requestId, steps };
}

export type JobFunctionOptions = {
    /**
     * Called once per run with the request identifier that caused it, before
     * any step. The application uses it to tag the observability scope, so a
     * failure inside a job — a separate invocation, minutes later — is
     * attributable to the request that triggered it by that identifier alone.
     *
     * A callback rather than a direct dependency: this package stays free of
     * any observability vendor, which is what keeps it testable without a stub.
     */
    onRun?: (requestId: string) => void;
};

/**
 * Builds every job function.
 *
 * Function-level concurrency comes from configuration, so the ceiling moves
 * with the plan and the provider rate limit without a code change.
 */
export function createJobFunctions(
    client: Inngest,
    cache: Cache,
    config: JobsConfig,
    options: JobFunctionOptions = {},
) {
    const concurrency = config.INNGEST_CONCURRENCY_LIMIT;

    const progressDemo = client.createFunction(
        {
            id: "platform-progress-demo",
            name: "Platform progress demo",
            concurrency: { limit: concurrency },
            triggers: [EVENTS["platform/progress.demo"]],
        },
        ({ event, step }) => {
            options.onRun?.(event.data.requestId);
            return runProgressDemo(cache, event.data, step, concurrency);
        },
    );

    return [progressDemo];
}

export type JobFunctions = ReturnType<typeof createJobFunctions>;
