import type { Context } from "./context";
import { hasPurchased } from "./credits";

/**
 * Tier resolution (ADR 0004, SM12). A Guardian is "paid" once the Credit
 * ledger holds a purchase of theirs — a pack, or a plan's month — and
 * "free" otherwise. Sign-up Credits do not make anyone paid. A purchase
 * later refunded still counts: paid means "has bought", read literally.
 *
 * Read from our own database on each mutation, never from the payment
 * provider, so a provider outage cannot change anyone's tier.
 *
 * Paid buys two things: no watermark on what is made from then on, and the
 * larger retry budget.
 */

export const TIERS = ["free", "paid"] as const;
export type Tier = (typeof TIERS)[number];

/**
 * Page regenerations allowed per Story, per tier (S10): limited free,
 * generous paid. The budget applies to each counter — text regenerations
 * (`text_retry_count`) and illustration retries (S9,
 * `illustration_retry_count`) each get this many. The counters live on the
 * Story row.
 */
export const RETRY_BUDGETS: Record<Tier, number> = { free: 3, paid: 25 };

/** The caller's tier. Unsigned callers are free. */
export async function resolveTier(
    ctx: Pick<Context, "session" | "db">,
): Promise<Tier> {
    const accountHolderId = ctx.session?.user.id;
    if (!accountHolderId) return "free";
    return (await hasPurchased(ctx.db, accountHolderId)) ? "paid" : "free";
}
