import type { Purchase } from "@bramble/auth";

import { PURCHASE_OFFERS } from "./prices";

/**
 * When purchased Credits expire (SM11). Pure: no IO.
 *
 * - A **pack** lasts twelve months from the day it was paid for.
 * - A **plan** grants each month's Credits when that month is paid for,
 *   and they last until the end of the following month: one month of
 *   rollover, so a month's remainder is still spendable while the next
 *   month's Credits arrive.
 */

export const PACK_MONTHS = 12;
/** How many periods past its own a plan period's Credits last. */
export const PLAN_ROLLOVER_PERIODS = 1;

/**
 * The same day `months` calendar months on, in UTC, clamped to the last
 * day of a shorter month (31 January plus one month is 28 or 29 February).
 */
export function addMonths(date: Date, months: number): Date {
    const moved = new Date(date.getTime());
    const day = moved.getUTCDate();
    moved.setUTCDate(1);
    moved.setUTCMonth(moved.getUTCMonth() + months);
    const lastDay = new Date(
        Date.UTC(moved.getUTCFullYear(), moved.getUTCMonth() + 1, 0),
    ).getUTCDate();
    moved.setUTCDate(Math.min(day, lastDay));
    return moved;
}

export type PaidFor = {
    paidAt: Date;
    /** The plan period the payment covers; none for a pack. */
    period: { start: Date; end: Date } | null;
};

/** When the Credits a purchase grants stop counting. */
export function purchaseExpiry(purchase: Purchase, paid: PaidFor): Date {
    if (PURCHASE_OFFERS[purchase].kind === "pack") {
        return addMonths(paid.paidAt, PACK_MONTHS);
    }
    // A plan period the provider did not describe is taken to be the
    // month starting when it was paid.
    const periodEnd = paid.period?.end ?? addMonths(paid.paidAt, 1);
    return addMonths(periodEnd, PLAN_ROLLOVER_PERIODS);
}
