import { type Cache, jobIdempotencyKey } from "@cartoon/cache";
import { Inngest } from "inngest";

import type { JobsConfig } from "./config";
import { EVENTS, type EventInput, type EventName } from "./events";
import { serveGuard } from "./serve";
import type { Jobs, PublishOptions, PublishResult } from "./types";

export const INNGEST_APP_ID = "cartoon";

/** Long enough to cover a retried client submit, short enough to free the key. */
const DEFAULT_IDEMPOTENCY_WINDOW_SECONDS = 15 * 60;

export type CreateJobsOptions = {
    /** Points the client at a local Inngest dev server. */
    isDev?: boolean;
    idempotencyWindowSeconds?: number;
};

export function createInngestClient(
    config: JobsConfig,
    options: CreateJobsOptions = {},
): Inngest {
    // The guard runs here, at construction, so a deployment missing its signing
    // key fails at boot rather than on the first inbound job request.
    const { signingKey } = serveGuard(config);

    return new Inngest({
        id: INNGEST_APP_ID,
        eventKey: config.INNGEST_EVENT_KEY,
        signingKey,
        isDev: options.isDev,
    });
}

/**
 * Builds the `Jobs` publishing interface.
 *
 * Takes an already-constructed `Cache`: idempotency keys live there, so the
 * dependency is structural rather than incidental.
 */
export function createJobs(
    client: Inngest,
    cache: Cache,
    options: CreateJobsOptions = {},
): Jobs {
    const defaultWindow =
        options.idempotencyWindowSeconds ?? DEFAULT_IDEMPOTENCY_WINDOW_SECONDS;

    return {
        async publish<Name extends EventName>(
            name: Name,
            data: EventInput<Name>,
            publishOptions: PublishOptions,
        ): Promise<PublishResult> {
            if (publishOptions.idempotencyKey) {
                const claimed = await cache.claimIdempotency(
                    jobIdempotencyKey(name, publishOptions.idempotencyKey),
                    publishOptions.idempotencyWindowSeconds ?? defaultWindow,
                );
                if (!claimed) return { published: false, eventIds: [] };
            }

            // The registry's schema validates here, so a misshapen payload fails at
            // publish rather than inside a step minutes later.
            const event = EVENTS[name].create({
                ...data,
                requestId: publishOptions.requestId,
            } as never);
            await event.validate();

            const result = await client.send(event);
            return { published: true, eventIds: result.ids };
        },
    };
}
