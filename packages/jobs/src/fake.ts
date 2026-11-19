import { type Cache, jobIdempotencyKey } from "@cartoon/cache";

import {
    EVENTS,
    type EventInput,
    type EventName,
    type EventPayload,
} from "./events";
import type { StepRunner } from "./steps";
import type { Jobs, PublishOptions, PublishResult } from "./types";

export type RecordedEvent<Name extends EventName = EventName> = {
    name: Name;
    data: EventPayload<Name>;
    idempotencyKey?: string;
};

export type FakeJobsOptions = {
    cache: Cache;
    idempotencyWindowSeconds?: number;
    /**
     * Handlers run inline on publish, so a test sees a job's effects without a
     * job runner. Omit a handler and the event is only recorded.
     */
    handlers?: {
        [Name in EventName]?: (
            payload: EventPayload<Name>,
            step: StepRunner,
        ) => Promise<unknown>;
    };
};

export type FakeJobs = Jobs & {
    /** Every event that was actually published, in order. */
    readonly published: readonly RecordedEvent[];
    /** Publishes suppressed by an idempotency key. */
    readonly suppressed: readonly RecordedEvent[];
    /** Step ids run inline, in order, for asserting on step granularity. */
    readonly steps: readonly string[];
    reset(): void;
};

const DEFAULT_IDEMPOTENCY_WINDOW_SECONDS = 15 * 60;

/**
 * In-memory `Jobs`. Records published events and runs handlers inline.
 *
 * Idempotency goes through the same `Cache` the real implementation uses, so
 * a test exercises the real claim semantics rather than a second copy of
 * them.
 */
export function createFakeJobs(options: FakeJobsOptions): FakeJobs {
    const window =
        options.idempotencyWindowSeconds ?? DEFAULT_IDEMPOTENCY_WINDOW_SECONDS;

    const published: RecordedEvent[] = [];
    const suppressed: RecordedEvent[] = [];
    const steps: string[] = [];

    const step: StepRunner = {
        async run<T>(id: string, handler: () => Promise<T>): Promise<unknown> {
            steps.push(id);
            return handler();
        },
    };

    return {
        get published() {
            return published;
        },
        get suppressed() {
            return suppressed;
        },
        get steps() {
            return steps;
        },

        reset() {
            published.length = 0;
            suppressed.length = 0;
            steps.length = 0;
        },

        async publish<Name extends EventName>(
            name: Name,
            data: EventInput<Name>,
            publishOptions: PublishOptions,
        ): Promise<PublishResult> {
            const payload = {
                ...data,
                requestId: publishOptions.requestId,
            } as EventPayload<Name>;

            // The registry's schema validates here too, so the fake rejects exactly
            // what the real client would.
            const parsed = EVENTS[name].schema.safeParse(payload);
            if (!parsed.success) {
                throw new Error(
                    `fake jobs: payload for "${name}" does not satisfy its registered schema: ${JSON.stringify(parsed.error.issues)}`,
                );
            }

            const record: RecordedEvent<Name> = {
                name,
                data: payload,
                idempotencyKey: publishOptions.idempotencyKey,
            };

            if (publishOptions.idempotencyKey) {
                const claimed = await options.cache.claimIdempotency(
                    jobIdempotencyKey(name, publishOptions.idempotencyKey),
                    publishOptions.idempotencyWindowSeconds ?? window,
                );
                if (!claimed) {
                    suppressed.push(record as RecordedEvent);
                    return { published: false, eventIds: [] };
                }
            }

            published.push(record as RecordedEvent);

            const handler = options.handlers?.[name];
            if (handler) await handler(payload, step);

            return { published: true, eventIds: [`fake-${published.length}`] };
        },
    };
}
