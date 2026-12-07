import { Semaphore, type StepRunner } from "@bramble/jobs";

/**
 * The shape every generation job's fan-out takes (ADR 0012): chains of
 * steps run interleaved under one ceiling per lane, and one failure halts
 * the run.
 *
 * Lanes exist because the expensive calls answer to different rate limits
 * — text and image providers, or a speech provider and a rasteriser — and
 * nothing should wait for a phase to end: a Page's illustration starts the
 * moment its text is written. Each expensive unit is still exactly one step
 * (the jobs README's rule), so each retries alone.
 *
 * One failure halts the run: nothing new starts after it, and the calls
 * already in flight are allowed to land, since each is its own step and
 * what it made is kept for the resume. The first real error is what the
 * Guardian is told about; the halts are not errors.
 */

/** Not a failure of its own: this unit never started because another unit failed. */
export class HaltedError extends Error {
    constructor() {
        super("Generation halted after an earlier failure");
        this.name = "HaltedError";
    }
}

/** One expensive unit as one step, taking a slot from its lane's ceiling. */
export type Lane = <T>(id: string, work: () => Promise<T>) => Promise<T>;

export type Pipeline<Name extends string> = {
    lane(name: Name): Lane;
    /**
     * Starts every chain, waits for all of them to land or halt, and
     * rethrows the first real failure. Resolves when every chain finished.
     */
    settle(chains: ReadonlyArray<() => Promise<unknown>>): Promise<void>;
};

export function pipeline<Name extends string>(
    step: StepRunner,
    ceilings: Record<Name, number>,
): Pipeline<Name> {
    const slots = Object.fromEntries(
        Object.entries<number>(ceilings).map(([name, limit]) => [
            name,
            new Semaphore(limit),
        ]),
    ) as Record<Name, Semaphore>;
    let halted = false;

    return {
        lane: (name) => (id, work) =>
            slots[name].use(() => {
                if (halted) throw new HaltedError();
                return step.run(id, work) as Promise<never>;
            }),
        async settle(chains) {
            const outcomes = await Promise.allSettled(
                chains.map((chain) =>
                    chain().catch((error: unknown) => {
                        halted = true;
                        throw error;
                    }),
                ),
            );
            const failure = outcomes.find(
                (outcome): outcome is PromiseRejectedResult =>
                    outcome.status === "rejected" &&
                    !(outcome.reason instanceof HaltedError),
            );
            if (failure) throw failure.reason;
        },
    };
}
