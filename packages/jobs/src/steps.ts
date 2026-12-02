/**
 * The runner's "stop, retrying cannot help" signal, re-exported so a job
 * package reaches for it without taking a direct Inngest dependency.
 *
 * A step that throws is retried five times with growing backoff. That is
 * right for a busy provider and wrong for a safety refusal or a Reading
 * Level violation, where every retry is a paid call producing the same no
 * while a Guardian watches a spinner. Those throw this instead.
 */
export { NonRetriableError } from "inngest";

/**
 * Step helpers.
 *
 * Inngest executes each step as a separate invocation of our own function, so
 * **a step is bounded by the function timeout**. The rule this enforces is in
 * the package README; `fanOut` is the shape that follows it.
 */

/**
 * The slice of Inngest's step tooling these helpers need.
 *
 * `run` returns `unknown` because step output crosses an invocation boundary
 * and is JSON-serialised on the way: a `Date` in, a string out. Helpers below
 * narrow it back to the worker's return type, which is accurate for the
 * JSON-safe values a step should be returning anyway.
 */
export type StepRunner = {
    run<T>(id: string, handler: () => Promise<T>): Promise<unknown>;
};

export type FanOutOptions<Item> = {
    /**
     * Maximum steps in flight at once. **Configuration, not a constant**: it
     * must sit below both the provider rate limit and the Inngest plan's
     * concurrent-step allowance, and both change without any code changing.
     */
    concurrency: number;
    /** Stable, unique step id per item. Inngest memoises on it. */
    stepId: (item: Item, index: number) => string;
};

/**
 * Runs one expensive unit of work per step, never more, with an explicit
 * ceiling on how many are in flight.
 *
 * Each item becomes its own step, so each retries alone. That per-step retry
 * granularity is what later makes single-item regeneration a free capability
 * rather than a feature.
 */
export async function fanOut<Item, Result>(
    step: StepRunner,
    items: readonly Item[],
    options: FanOutOptions<Item>,
    worker: (item: Item, index: number) => Promise<Result>,
): Promise<Result[]> {
    const limit = Math.floor(options.concurrency);
    if (!Number.isFinite(limit) || limit < 1) {
        throw new Error(
            `fanOut needs a concurrency ceiling of at least 1; received ${String(options.concurrency)}`,
        );
    }

    const results: Result[] = new Array(items.length);

    /**
     * A sliding window, not waves: the moment one step finishes the next
     * item starts, so one slow call holds up one slot rather than the whole
     * batch. The ceiling is still exact.
     */
    const slots = new Semaphore(limit);
    await Promise.all(
        items.map(async (item, index) => {
            results[index] = (await slots.use(
                () =>
                    step.run(options.stepId(item, index), () =>
                        worker(item, index),
                    ) as Promise<Result>,
            )) as Result;
        }),
    );

    return results;
}

/**
 * A counting semaphore: at most `limit` callers inside `use` at once.
 *
 * This is what lets two fan-outs with different ceilings — text calls and
 * image calls answer to different rate limits — run interleaved in one job:
 * each expensive call takes a slot from its own semaphore, and a Page's
 * illustration can start the moment its text is written rather than after
 * every text is.
 */
export class Semaphore {
    private active = 0;
    private readonly waiting: Array<() => void> = [];

    constructor(private readonly limit: number) {
        if (!Number.isFinite(limit) || limit < 1) {
            throw new Error(
                `Semaphore needs a limit of at least 1; received ${String(limit)}`,
            );
        }
    }

    async use<T>(work: () => Promise<T>): Promise<T> {
        if (this.active >= this.limit) {
            await new Promise<void>((resolve) => this.waiting.push(resolve));
        }
        this.active += 1;
        try {
            return await work();
        } finally {
            this.active -= 1;
            this.waiting.shift()?.();
        }
    }
}

/**
 * The ceilings a generation job runs under: how many text calls and how
 * many image calls may be in flight at once. Two numbers because the two
 * providers have two rate limits, and because the whole point of running
 * them interleaved is that neither waits for the other.
 */
export type GenerationConcurrency = {
    text: number;
    image: number;
};
