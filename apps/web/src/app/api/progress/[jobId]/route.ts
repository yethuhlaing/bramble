import { auth, cache } from "../../../../services";
import { progressHub } from "../../../../progress";

/**
 * Server-sent progress for one job.
 *
 * Progress is pushed rather than polled by the browser: a two-second client
 * tick would spend hundreds of cache commands per job, and the Upstash free
 * tier's 500,000 commands/month is a real constraint. The hub reads once per
 * tick **per job**, not per connection, so a second tab is free.
 */
export async function GET(
    request: Request,
    { params }: { params: Promise<{ jobId: string }> },
): Promise<Response> {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session) {
        return new Response("Unauthorized", { status: 401 });
    }

    const { jobId } = await params;

    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
            let open = true;

            const send = (event: string, data: unknown): void => {
                if (!open) return;
                controller.enqueue(
                    encoder.encode(
                        `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
                    ),
                );
            };

            // A client connecting mid-job starts from the latest snapshot rather
            // than from nothing.
            const snapshot = await cache.readProgress(jobId);
            if (snapshot) send("progress", snapshot);

            const unsubscribe = progressHub.subscribe(
                jobId,
                (progressEvent) => {
                    send("progress", progressEvent);
                    if (progressEvent.terminal) {
                        open = false;
                        unsubscribe();
                        controller.close();
                    }
                },
            );

            request.signal.addEventListener("abort", () => {
                open = false;
                unsubscribe();
                try {
                    controller.close();
                } catch {
                    // Already closed by the terminal event.
                }
            });
        },
    });

    return new Response(stream, {
        headers: {
            "content-type": "text/event-stream",
            "cache-control": "no-cache, no-transform",
            connection: "keep-alive",
            // Vercel buffers responses unless told otherwise.
            "x-accel-buffering": "no",
        },
    });
}
