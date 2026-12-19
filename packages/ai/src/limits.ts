/**
 * Every concurrency ceiling the product runs under, in one place.
 *
 * These are tuning knobs, not deployment config: they follow the provider
 * and Inngest plans this product is on, not which machine it runs on, so
 * they live in code beside the model bindings (`roles.ts`) and the
 * catalogue (`catalog.ts`) rather than in the environment. Change a number
 * here and every job picks it up on the next deploy.
 */

/**
 * Ceiling on concurrent Inngest steps in a fan-out, and on concurrent runs
 * of each job function. Must sit below both the provider rate limits and
 * the Inngest plan's concurrent-step allowance (Hobby ~5, Pro ~100 as of
 * November 2026; re-check the account's billing page before raising it).
 */
export const JOB_CONCURRENCY_LIMIT = 4;

export const AI_CONCURRENCY = {
    /**
     * Text model calls one run may have in flight at once. Must sit below
     * the text provider's rate limit. Speech calls share this ceiling.
     */
    text: 8,
    /**
     * Image model calls one run may have in flight at once. Must sit below
     * the fal concurrency tier (10 at the time of writing). Frame baking and
     * Film clips, which are this machine's own work, share this ceiling.
     */
    image: 8,
} as const satisfies { text: number; image: number };

export type AiConcurrency = typeof AI_CONCURRENCY;
