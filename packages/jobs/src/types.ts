import type { EventInput, EventName } from "./events";

export type PublishOptions = {
    /** The request that caused this event. Carried on every payload. */
    requestId: string;
    /**
     * Caller-supplied idempotency key. A duplicate key within the window is a
     * no-op. Keys live in `@cartoon/cache`.
     */
    idempotencyKey?: string;
    /** Defaults to the factory's configured window. */
    idempotencyWindowSeconds?: number;
};

export type PublishResult = {
    /** False when an idempotency key suppressed the publish. */
    published: boolean;
    /** Provider event ids, empty when suppressed. */
    eventIds: string[];
};

/**
 * The dependency contract for publishing. Both the Inngest-backed
 * implementation and the fake satisfy it.
 */
export interface Jobs {
    publish<Name extends EventName>(
        name: Name,
        data: EventInput<Name>,
        options: PublishOptions,
    ): Promise<PublishResult>;
}
