import type { Context } from "./context";

/**
 * Tier resolution (S12, ADR 0004). A Guardian is "paid" when Polar says the
 * one-off unlock was bought, and "free" otherwise — resolved per mutation
 * through `ctx.payments`, never stored in our database, so a refund or a
 * support-desk grant takes effect on the next request.
 */

export const TIERS = ["free", "paid"] as const;
export type Tier = (typeof TIERS)[number];

/**
 * Page regenerations allowed per Story, per tier (S10): limited free,
 * generous paid. The budget applies to each counter — text regenerations
 * (`text_retry_count`) and illustration retries (S9,
 * `illustration_retry_count`) each get this many. The COUNTERS live on the
 * Story row, so enforcing a budget never needs a Polar read beyond the one
 * tier resolution at the top of the mutation.
 */
export const RETRY_BUDGETS: Record<Tier, number> = { free: 3, paid: 25 };

/**
 * Resolves the caller's tier from Polar. Unsigned callers are free; so is
 * anyone Polar cannot vouch for while it is unreachable — the free
 * experience must never depend on Polar being up, and an outage must not
 * grant paid access.
 */
export async function resolveTier(
    ctx: Pick<Context, "session" | "payments">,
): Promise<Tier> {
    const accountHolderId = ctx.session?.user.id;
    if (!accountHolderId) {
        return "free";
    }
    try {
        return (await ctx.payments.hasUnlocked(accountHolderId))
            ? "paid"
            : "free";
    } catch {
        return "free";
    }
}
