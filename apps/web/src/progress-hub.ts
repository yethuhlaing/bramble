import type { Cache, ProgressEvent } from "@bramble/cache";

/**
 * Server-side fan-out for job progress.
 *
 * Progress is **pushed to the browser over server-sent events**. Client
 * polling at a two-second tick would consume hundreds of cache commands per
 * job, and the Upstash free tier's 500,000 commands/month is a real
 * constraint.
 *
 * Upstash's REST API supports neither pub/sub nor blocking reads, so
 * *something* has to poll. The hub is what keeps that from multiplying: one
 * reader per job, shared by every connection watching it, so a parent with
 * the story open in two tabs costs what one tab costs. Vercel Fluid Compute
 * keeps concurrent requests in one instance, which is what makes a shared
 * in-process reader work at all.
 *
 * The reader also backs off while a job is quiet and stops on the terminal
 * event, so a finished job costs nothing.
 */

export type ProgressListener = (event: ProgressEvent) => void;

export type ProgressHubOptions = {
    /** Interval while a job is actively producing events. */
    activeIntervalMs?: number;
    /** Ceiling the interval backs off to while a job is quiet. */
    idleIntervalMs?: number;
    /** Gives up on a job that never reaches a terminal event. */
    maxDurationMs?: number;
};

type Watch = {
    listeners: Set<ProgressListener>;
    cursor: string | null;
    timer: ReturnType<typeof setTimeout> | null;
    intervalMs: number;
    startedAt: number;
    stopped: boolean;
};

const DEFAULTS = {
    activeIntervalMs: 1_000,
    idleIntervalMs: 8_000,
    maxDurationMs: 30 * 60_000,
};

export type ProgressHub = {
    /**
     * Replays everything already recorded, then streams what follows. Returns
     * an unsubscribe. The last subscriber leaving stops the reader.
     */
    subscribe(jobId: string, listener: ProgressListener): () => void;
    /** Live reader count, for the health endpoint and tests. */
    size(): number;
};

export function createProgressHub(
    cache: Cache,
    options: ProgressHubOptions = {},
): ProgressHub {
    const settings = { ...DEFAULTS, ...options };
    const watches = new Map<string, Watch>();

    function stop(jobId: string): void {
        const watch = watches.get(jobId);
        if (!watch) return;
        watch.stopped = true;
        if (watch.timer) clearTimeout(watch.timer);
        watches.delete(jobId);
    }

    function schedule(jobId: string, watch: Watch): void {
        if (watch.stopped || watch.listeners.size === 0) return;
        watch.timer = setTimeout(
            () => void poll(jobId, watch),
            watch.intervalMs,
        );
    }

    async function poll(jobId: string, watch: Watch): Promise<void> {
        if (watch.stopped) return;

        if (Date.now() - watch.startedAt > settings.maxDurationMs) {
            stop(jobId);
            return;
        }

        // One read per tick, for every connection watching this job.
        const events = await cache.readProgressSince(jobId, watch.cursor);

        if (events.length === 0) {
            // Back off while quiet, so an idle job costs a fraction of a tick.
            watch.intervalMs = Math.min(
                watch.intervalMs * 2,
                settings.idleIntervalMs,
            );
            schedule(jobId, watch);
            return;
        }

        watch.intervalMs = settings.activeIntervalMs;
        watch.cursor = events[events.length - 1]?.id ?? watch.cursor;

        for (const event of events) {
            for (const listener of watch.listeners) listener(event);
        }

        if (events.some((event) => event.terminal)) {
            stop(jobId);
            return;
        }

        schedule(jobId, watch);
    }

    return {
        subscribe(jobId: string, listener: ProgressListener): () => void {
            let watch = watches.get(jobId);

            if (!watch) {
                watch = {
                    listeners: new Set(),
                    cursor: null,
                    timer: null,
                    intervalMs: settings.activeIntervalMs,
                    startedAt: Date.now(),
                    stopped: false,
                };
                watches.set(jobId, watch);
                void poll(jobId, watch);
            } else {
                // A late joiner gets everything so far, so an SSE reconnect does not
                // leave a progress bar stuck at whatever it last saw.
                void cache.readProgressSince(jobId, null).then((history) => {
                    for (const event of history) listener(event);
                });
            }

            watch.listeners.add(listener);

            return () => {
                const current = watches.get(jobId);
                if (!current) return;
                current.listeners.delete(listener);
                if (current.listeners.size === 0) stop(jobId);
            };
        },

        size() {
            return watches.size;
        },
    };
}
