import type { CreditDraw, CreditEntryKind } from "@bramble/db/schema/credit";

/**
 * Ledger arithmetic (SM9): the pure core of the Credit ledger.
 *
 * Everything an Account Holder can spend is worked out here from their
 * rows, and nothing is stored that could disagree with them. No IO: the
 * caller reads the rows, asks this what a write should be, and writes it.
 *
 * - A **lot** is a row holding Credits of its own: a grant, or the part of
 *   a refund whose lots had expired. What remains in it is its own Credits
 *   less every draw on it, plus every return to it.
 * - The **balance** is what remains in lots that have not expired. It can
 *   never be negative, because a spend is planned only from what remains.
 * - A **spend** draws from the lots that expire soonest, a lot that never
 *   expires last, so as few Credits as possible are lost to expiry.
 * - A **refund** gives a spend back in full, to the lots it came from. A
 *   lot that has expired since cannot take Credits back, so those come back
 *   as a fresh lot that lasts thirty days.
 * - An **expiry** row closes a lot early, taking what is left in it: a
 *   purchase refunded at the provider (SM11). A closed lot never counts
 *   again, and Credits a later refund would return to it stay with it, so
 *   a refunded purchase leaves no free Credits behind.
 */

/** How long refunded Credits last when the lot they came from has expired. */
export const REFUND_LOT_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** One ledger row, as the arithmetic reads it. */
export type LedgerRow = {
    id: string;
    sequence: number;
    kind: CreditEntryKind;
    credits: number;
    lotCredits: number;
    expiresAt: Date | null;
    draws: CreditDraw[];
    refundOf: string | null;
    reason: string;
    subjectId: string | null;
    createdAt: Date;
};

export type Lot = {
    id: string;
    remaining: number;
    expiresAt: Date | null;
    sequence: number;
    /** Closed early by an expiry row. */
    closed: boolean;
};

/** Whether a lot's Credits still count at `now`. */
function live(lot: Lot, now: Date): boolean {
    if (lot.closed) return false;
    return lot.expiresAt === null || lot.expiresAt.getTime() > now.getTime();
}

/** Every lot, expired or not, with what remains in it. */
export function lotsOf(rows: readonly LedgerRow[]): Lot[] {
    const lots = new Map<string, Lot>();
    for (const row of rows) {
        if (row.lotCredits > 0) {
            lots.set(row.id, {
                id: row.id,
                remaining: row.lotCredits,
                expiresAt: row.expiresAt,
                sequence: row.sequence,
                closed: false,
            });
        }
    }
    for (const row of rows) {
        const direction = row.kind === "refund" ? 1 : -1;
        for (const draw of row.draws) {
            const lot = lots.get(draw.lotId);
            if (!lot) continue;
            lot.remaining += direction * draw.credits;
            if (row.kind === "expiry") lot.closed = true;
        }
    }
    return [...lots.values()];
}

/** The lots that can still be spent from, soonest to expire first. */
function spendable(rows: readonly LedgerRow[], now: Date): Lot[] {
    return lotsOf(rows)
        .filter((lot) => lot.remaining > 0 && live(lot, now))
        .sort((a, b) => {
            const ae = a.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
            const be = b.expiresAt?.getTime() ?? Number.POSITIVE_INFINITY;
            return ae - be || a.sequence - b.sequence;
        });
}

export function balanceOf(rows: readonly LedgerRow[], now: Date): number {
    return spendable(rows, now).reduce((sum, lot) => sum + lot.remaining, 0);
}

/** When the next Credits will expire, or null when none ever will. */
export function soonestExpiry(
    rows: readonly LedgerRow[],
    now: Date,
): Date | null {
    return spendable(rows, now).find((lot) => lot.expiresAt)?.expiresAt ?? null;
}

/** How many Credits expire soonest, and when; null when none ever will. */
export function soonestExpiring(
    rows: readonly LedgerRow[],
    now: Date,
): { at: Date; credits: number } | null {
    const at = soonestExpiry(rows, now);
    if (!at) return null;
    const credits = spendable(rows, now)
        .filter((lot) => lot.expiresAt?.getTime() === at.getTime())
        .reduce((sum, lot) => sum + lot.remaining, 0);
    return { at, credits };
}

export type SpendPlan =
    | { ok: true; draws: CreditDraw[] }
    | { ok: false; price: number; balance: number; shortBy: number };

/**
 * Which lots a spend of `credits` draws from, or why it cannot be made.
 * A spend the balance does not cover draws nothing at all.
 */
export function planSpend(
    rows: readonly LedgerRow[],
    credits: number,
    now: Date,
): SpendPlan {
    if (!Number.isInteger(credits) || credits <= 0) {
        throw new Error(`A spend is a positive whole number; got ${credits}`);
    }
    const lots = spendable(rows, now);
    const balance = lots.reduce((sum, lot) => sum + lot.remaining, 0);
    if (balance < credits) {
        return {
            ok: false,
            price: credits,
            balance,
            shortBy: credits - balance,
        };
    }
    const draws: CreditDraw[] = [];
    let owed = credits;
    for (const lot of lots) {
        if (owed === 0) break;
        const taken = Math.min(lot.remaining, owed);
        draws.push({ lotId: lot.id, credits: taken });
        owed -= taken;
    }
    return { ok: true, draws };
}

export type RefundPlan = {
    credits: number;
    /** Returned to lots that are still live. */
    draws: CreditDraw[];
    /** Credits whose lot has expired: the refund holds them as a fresh lot. */
    lotCredits: number;
    expiresAt: Date | null;
};

/**
 * How a spend is given back in full, or null when there is nothing to give:
 * no such spend, or it was refunded already.
 */
export function planRefund(
    rows: readonly LedgerRow[],
    spendId: string,
    now: Date,
): RefundPlan | null {
    const spent = rows.find((row) => row.id === spendId);
    if (!spent || spent.kind !== "spend") return null;
    if (rows.some((row) => row.kind === "refund" && row.refundOf === spendId)) {
        return null;
    }
    const lots = new Map(lotsOf(rows).map((lot) => [lot.id, lot]));
    const draws: CreditDraw[] = [];
    let lotCredits = 0;
    for (const draw of spent.draws) {
        const lot = lots.get(draw.lotId);
        // A closed lot's Credits were refunded at the provider: they are
        // returned to it, where they no longer count.
        if (lot && (lot.closed || live(lot, now))) draws.push({ ...draw });
        else lotCredits += draw.credits;
    }
    return {
        credits: spent.credits,
        draws,
        lotCredits,
        expiresAt:
            lotCredits > 0
                ? new Date(now.getTime() + REFUND_LOT_DAYS * DAY_MS)
                : null,
    };
}

/**
 * How a lot is closed early (a purchase refunded at the provider): what is
 * left in it is taken, and it never counts again. Null when there is no
 * such lot, or it is closed already. A lot already spent to nothing is
 * still closed, taking nothing, so no later refund can refill it.
 */
export function planClose(
    rows: readonly LedgerRow[],
    lotId: string,
): { credits: number; draws: CreditDraw[] } | null {
    const lot = lotsOf(rows).find((candidate) => candidate.id === lotId);
    if (!lot || lot.closed) return null;
    const left = Math.max(0, lot.remaining);
    return { credits: left, draws: [{ lotId, credits: left }] };
}

export type HistoryEntry = {
    id: string;
    kind: "granted" | "spent" | "refunded" | "expired";
    credits: number;
    at: Date;
    reason: string;
    subjectId: string | null;
    /** On a grant, or a refund that came back as a fresh lot. */
    expiresAt: Date | null;
};

const HISTORY_KIND: Record<CreditEntryKind, HistoryEntry["kind"]> = {
    grant: "granted",
    spend: "spent",
    refund: "refunded",
    expiry: "expired",
};

/**
 * What was granted, spent, refunded and expired, newest first. A lot that
 * ran out its time with Credits left in it shows as expired at that time,
 * though no row was written for it: the arithmetic already stops counting
 * it, and the history says so.
 */
export function historyOf(
    rows: readonly LedgerRow[],
    now: Date,
): HistoryEntry[] {
    // A lot closed with nothing left in it moved no Credits.
    const moved = rows.filter((row) => row.credits > 0);
    const written = moved.map((row): HistoryEntry => ({
        id: row.id,
        kind: HISTORY_KIND[row.kind],
        credits: row.credits,
        at: row.createdAt,
        reason: row.reason,
        subjectId: row.subjectId,
        expiresAt: row.lotCredits > 0 ? row.expiresAt : null,
    }));
    const lapsed = lotsOf(rows)
        .filter((lot) => lot.remaining > 0 && !lot.closed && !live(lot, now))
        .map((lot): HistoryEntry => {
            const source = rows.find((row) => row.id === lot.id)!;
            return {
                id: `${lot.id}:expired`,
                kind: "expired",
                credits: lot.remaining,
                at: lot.expiresAt!,
                reason: source.reason,
                subjectId: null,
                expiresAt: null,
            };
        });
    // Newest first; rows written in the same instant keep ledger order.
    return [...written, ...lapsed]
        .map((entry, order) => ({ entry, order }))
        .sort(
            (a, b) =>
                b.entry.at.getTime() - a.entry.at.getTime() ||
                b.order - a.order,
        )
        .map(({ entry }) => entry);
}
