"use client";

import type { StoryProgressData } from "@bramble/api/jobs/generateStory";
import { useEffect, useState } from "react";

/**
 * The browser end of `/api/progress/[jobId]` (F7).
 *
 * Progress is pushed, not polled — the route exists precisely so a client
 * tick does not spend hundreds of cache commands per Story — so this is an
 * `EventSource` and nothing more. For a Story the job id *is* the Story id
 * (`story.generate` returns `{ jobId: storyId }`).
 *
 * The connection closes on the terminal event and is never reopened:
 * `EventSource` reconnects on its own when a stream ends, and a finished job
 * would be re-subscribed forever.
 */

/** Mirrors `ProgressEvent` from @bramble/cache, over the wire. */
export type StoryProgress = {
    id: string;
    jobId: string;
    state: string;
    ratio: number | null;
    message?: string;
    /** The job's own cumulative account of what is done (S4). */
    data?: StoryProgressData;
    terminal: boolean;
    at: number;
};

export function useStoryProgress(storyId: string | null): {
    latest: StoryProgress | null;
    /** True once a terminal event has arrived, whatever its state. */
    finished: boolean;
} {
    const [latest, setLatest] = useState<StoryProgress | null>(null);

    useEffect(() => {
        if (!storyId) return;

        const source = new EventSource(`/api/progress/${storyId}`);

        const onProgress = (event: MessageEvent<string>) => {
            let next: StoryProgress;
            try {
                next = JSON.parse(event.data) as StoryProgress;
            } catch {
                return;
            }
            setLatest(next);
            if (next.terminal) {
                source.close();
            }
        };

        source.addEventListener("progress", onProgress as EventListener);

        return () => {
            source.removeEventListener("progress", onProgress as EventListener);
            source.close();
        };
    }, [storyId]);

    return { latest, finished: latest?.terminal === true };
}
