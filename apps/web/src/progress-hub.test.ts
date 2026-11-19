import { createFakeCache } from "@cartoon/cache";
import { createFakeJobs, runProgressDemo } from "@cartoon/jobs";
import type { ProgressEvent } from "@cartoon/cache";
import { describe, expect, it } from "vitest";

import { createProgressHub } from "./progress-hub";

/**
 * The progress channel, end to end, with the trivial job.
 *
 * The job publishes progress; the hub reads it; a subscriber — which is what
 * the SSE route is — receives every transition and stops on the terminal one.
 * The job body here is the real one, not a reimplementation of it.
 */

const CONCURRENCY = 2;

function collect(): {
    listener: (event: ProgressEvent) => void;
    events: ProgressEvent[];
} {
    const events: ProgressEvent[] = [];
    return { listener: (event) => events.push(event), events };
}

async function settle(hub: { size(): number }): Promise<void> {
    // The hub polls on a timer; give it room to drain and stop.
    const deadline = Date.now() + 5_000;
    while (hub.size() > 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
}

describe("progress channel", () => {
    it("carries a job's transitions to a subscriber and stops when it ends", async () => {
        const cache = createFakeCache();
        const jobs = createFakeJobs({
            cache,
            handlers: {
                "platform/progress.demo": (payload, step) =>
                    runProgressDemo(cache, payload, step, CONCURRENCY),
            },
        });

        const hub = createProgressHub(cache, {
            activeIntervalMs: 5,
            idleIntervalMs: 10,
            maxDurationMs: 5_000,
        });

        const first = collect();
        const unsubscribe = hub.subscribe("job-1", first.listener);

        await jobs.publish(
            "platform/progress.demo",
            { jobId: "job-1", steps: 3 },
            { requestId: "request-1" },
        );

        await settle(hub);
        unsubscribe();

        // Start, one per unit, finish.
        expect(first.events.map((event) => event.state)).toEqual([
            "started",
            "working",
            "working",
            "working",
            "completed",
        ]);
        expect(first.events.at(-1)?.terminal).toBe(true);
        expect(first.events.at(-1)?.ratio).toBe(1);

        // The reader stops on the terminal event, so a finished job costs nothing.
        expect(hub.size()).toBe(0);
    });

    it("runs one step per unit of work, never a loop inside one step", async () => {
        const cache = createFakeCache();
        const jobs = createFakeJobs({
            cache,
            handlers: {
                "platform/progress.demo": (payload, step) =>
                    runProgressDemo(cache, payload, step, CONCURRENCY),
            },
        });

        await jobs.publish(
            "platform/progress.demo",
            { jobId: "job-2", steps: 4 },
            { requestId: "request-2" },
        );

        // Four units, four steps, each retryable alone. A job that iterated
        // inside one step would show up here as one step id instead of four.
        expect(jobs.steps).toEqual([
            "start",
            "unit-0",
            "unit-1",
            "unit-2",
            "unit-3",
            "finish",
        ]);
    });

    it("serves two subscribers of the same job from one reader", async () => {
        const cache = createFakeCache();

        const hub = createProgressHub(cache, {
            activeIntervalMs: 5,
            idleIntervalMs: 10,
            maxDurationMs: 5_000,
        });

        const first = collect();
        const second = collect();

        hub.subscribe("job-3", first.listener);
        hub.subscribe("job-3", second.listener);

        // One reader, not two. A parent with the story open in two tabs costs
        // what one tab costs — which is the whole reason the hub exists.
        expect(hub.size()).toBe(1);

        await cache.publishProgress(
            "job-3",
            { state: "completed", ratio: 1, terminal: true },
            60,
        );

        await settle(hub);

        expect(first.events).toHaveLength(1);
        expect(second.events).toHaveLength(1);
    });
});
