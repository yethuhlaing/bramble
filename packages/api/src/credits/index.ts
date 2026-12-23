import { PURCHASES, type Purchase } from "@bramble/auth";
import type { Database } from "@bramble/db";
import { creditLedger } from "@bramble/db/schema/credit";
import { TRPCError } from "@trpc/server";
import type { BatchItem } from "drizzle-orm/batch";
import { and, asc, eq, inArray } from "drizzle-orm";

import {
    balanceOf,
    historyOf,
    planClose,
    planRefund,
    planSpend,
    soonestExpiring,
    type HistoryEntry,
    type LedgerRow,
} from "./ledger";
import {
    PRICES,
    PRODUCT_LABELS,
    SIGNUP_GRANT_CREDITS,
    priceOf,
    PURCHASE_OFFERS,
    purchaseLabel,
    type Product,
} from "./prices";

/**
 * Credit operations (SM9): the one module routers and jobs move Credits
 * through.
 *
 * Each write can carry statements of the caller's own — a Story moving
 * into generating, a Story marked failed — and commits them in the same
 * database transaction as its ledger row, or none of them. That is the
 * whole reason the ledger lives here rather than at the payment provider.
 *
 * Every write carries an idempotency key, unique across the ledger: a
 * repeated event or a re-run job step finds its row already written and
 * writes nothing, its own statements included. Two writes made from the
 * same reading of one Account Holder's ledger cannot both land (each takes
 * the next place in it); the one refused reads again and plans again, so a
 * second concurrent spend is planned against what the first left.
 */

export { SIGNUP_GRANT_CREDITS };

/** A statement committed with a ledger row, or not at all. */
export type Alongside = BatchItem<"pg">;

const SIGNUP_REASON = "signup";

/** How many times a write is planned again after losing a race. */
const MAX_ATTEMPTS = 5;

/**
 * A spend the balance does not cover. Refused before any work, with the
 * price, the balance and how far short, in the Guardian's terms.
 */
export class NotEnoughCreditsError extends TRPCError {
    readonly price: number;
    readonly balance: number;
    readonly shortBy: number;

    constructor(shortfall: {
        price: number;
        balance: number;
        shortBy: number;
    }) {
        super({
            code: "PAYMENT_REQUIRED",
            message: notEnoughMessage(shortfall),
        });
        this.price = shortfall.price;
        this.balance = shortfall.balance;
        this.shortBy = shortfall.shortBy;
    }
}

export function notEnoughMessage(shortfall: {
    price: number;
    balance: number;
    shortBy: number;
}): string {
    return `This costs ${shortfall.price} Credits and you have ${shortfall.balance}, so you are ${shortfall.shortBy} short.`;
}

type Written = { entry: LedgerRow; written: boolean };

/** The row an idempotency key already wrote, if any. */
export async function entryByKey(
    db: Database,
    key: string,
): Promise<(LedgerRow & { accountHolderId: string }) | null> {
    const [row] = await db
        .select()
        .from(creditLedger)
        .where(eq(creditLedger.idempotencyKey, key))
        .limit(1);
    return row ?? null;
}

async function rowsOf(db: Database, holderId: string): Promise<LedgerRow[]> {
    return db
        .select()
        .from(creditLedger)
        .where(eq(creditLedger.accountHolderId, holderId))
        .orderBy(asc(creditLedger.sequence));
}

/** Which unique rule a failed write broke, if it broke one. */
function uniqueViolation(error: unknown): "key" | "sequence" | null {
    for (
        let cause = error;
        cause;
        cause = (cause as { cause?: unknown }).cause
    ) {
        const { code, constraint, message } = cause as {
            code?: string;
            constraint?: string;
            message?: string;
        };
        if (code !== "23505") continue;
        const named = `${constraint ?? ""} ${message ?? ""}`;
        if (named.includes("idempotency_key")) return "key";
        if (named.includes("sequence")) return "sequence";
    }
    return null;
}

type NewEntry = Omit<
    typeof creditLedger.$inferInsert,
    "accountHolderId" | "sequence" | "idempotencyKey"
>;

/**
 * Plans one row from the ledger as it stands and writes it with the
 * caller's statements, reading and planning again if another write took
 * its place first. A key already written returns that row and writes
 * nothing.
 */
async function write(
    db: Database,
    holderId: string,
    key: string,
    plan: (rows: LedgerRow[]) => NewEntry,
    alongside: readonly Alongside[],
): Promise<Written> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        const done = await entryByKey(db, key);
        if (done) return { entry: done, written: false };

        const rows = await rowsOf(db, holderId);
        const entry = {
            ...plan(rows),
            id: crypto.randomUUID(),
            accountHolderId: holderId,
            sequence: (rows.at(-1)?.sequence ?? 0) + 1,
            idempotencyKey: key,
        };
        try {
            await db.batch([
                db.insert(creditLedger).values(entry),
                ...alongside,
            ]);
            const [row] = await db
                .select()
                .from(creditLedger)
                .where(eq(creditLedger.id, entry.id));
            return { entry: row!, written: true };
        } catch (error) {
            // Lost a race: the same key written by a twin, or another write
            // took this place in the ledger. Either way, look again.
            if (uniqueViolation(error)) continue;
            throw error;
        }
    }
    throw new Error(`The Credit ledger for ${holderId} stayed busy`);
}

/**
 * The 20 Credits a new Account Holder is given, once. They never expire.
 * Given on the first read of a ledger rather than at sign-up, so an Account
 * Holder who signed up before Credits existed is given them the same way.
 */
async function ensureSignupGrant(db: Database, holderId: string) {
    return grant(db, {
        holderId,
        credits: SIGNUP_GRANT_CREDITS,
        expiresAt: null,
        reason: SIGNUP_REASON,
        key: `signup:${holderId}`,
    });
}

/** An Account Holder's ledger, sign-up grant included. */
export async function ledgerOf(
    db: Database,
    holderId: string,
): Promise<LedgerRow[]> {
    const rows = await rowsOf(db, holderId);
    if (rows.some((row) => row.reason === SIGNUP_REASON)) return rows;
    await ensureSignupGrant(db, holderId);
    return rowsOf(db, holderId);
}

export async function balance(
    db: Database,
    holderId: string,
    now = new Date(),
): Promise<number> {
    return balanceOf(await ledgerOf(db, holderId), now);
}

export type Quote = {
    /** What it costs, from the price table. */
    price: number;
    balance: number;
    /** How many more Credits it needs; zero when the balance covers it. */
    shortBy: number;
};

/** What a product costs this Account Holder, against what they have. */
export async function quote(
    db: Database,
    holderId: string,
    product: Product,
    now = new Date(),
): Promise<Quote> {
    const price = priceOf(product);
    const have = await balance(db, holderId, now);
    return { price, balance: have, shortBy: Math.max(0, price - have) };
}

export type CreditSummary = {
    balance: number;
    /** When the soonest-expiring Credits go, and how many: null if none do. */
    soonestExpiry: { at: Date; credits: number } | null;
    history: HistoryEntry[];
    /** Whether a monthly plan has granted Credits that still count. */
    subscriber: boolean;
};

/** Balance, when the next Credits expire, and everything that moved. */
export async function summary(
    db: Database,
    holderId: string,
    now = new Date(),
): Promise<CreditSummary> {
    const rows = await ledgerOf(db, holderId);
    return {
        balance: balanceOf(rows, now),
        soonestExpiry: soonestExpiring(rows, now),
        history: historyOf(rows, now),
        subscriber: rows.some(
            (row) =>
                row.kind === "grant" &&
                isPurchase(row.reason) &&
                PURCHASE_OFFERS[row.reason].kind === "plan" &&
                (row.expiresAt?.getTime() ?? 0) > now.getTime(),
        ),
    };
}

/** Why a purchase's lot was closed early: it was refunded at the provider. */
export const PURCHASE_REFUND_REASON = "purchase_refund";

export function isPurchase(reason: string): reason is Purchase {
    return (PURCHASES as readonly string[]).includes(reason);
}

/**
 * What a Guardian reads for a ledger reason, before any subject is named:
 * "Short Book", "Pack of 100 Credits", "Welcome Credits".
 */
export function reasonLabel(reason: string): string {
    if (reason === SIGNUP_REASON) return "Welcome Credits";
    if (reason === PURCHASE_REFUND_REASON) return "Purchase refunded";
    if (isPurchase(reason)) return purchaseLabel(reason);
    if (reason in PRICES) return PRODUCT_LABELS[reason as Product];
    return reason;
}

/**
 * Whether this Account Holder has ever bought Credits: a pack or a plan
 * period, refunded later or not. Sign-up Credits are not a purchase.
 */
export async function hasPurchased(
    db: Database,
    holderId: string,
): Promise<boolean> {
    const [row] = await db
        .select({ id: creditLedger.id })
        .from(creditLedger)
        .where(
            and(
                eq(creditLedger.accountHolderId, holderId),
                eq(creditLedger.kind, "grant"),
                inArray(creditLedger.reason, [...PURCHASES]),
            ),
        )
        .limit(1);
    return row !== undefined;
}

/**
 * The purchase grant a checkout made, once its event has landed: what the
 * page checkout returns to waits for.
 */
export async function purchaseGrantFor(
    db: Database,
    holderId: string,
    checkoutId: string,
): Promise<LedgerRow | null> {
    const [row] = await db
        .select()
        .from(creditLedger)
        .where(
            and(
                eq(creditLedger.accountHolderId, holderId),
                eq(creditLedger.kind, "grant"),
                eq(creditLedger.subjectId, checkoutId),
                inArray(creditLedger.reason, [...PURCHASES]),
            ),
        )
        .limit(1);
    return row ?? null;
}

/** Adds a lot of Credits that last until `expiresAt` (null: for ever). */
export async function grant(
    db: Database,
    input: {
        holderId: string;
        credits: number;
        expiresAt: Date | null;
        reason: string;
        key: string;
        /** What granted it, when something did: a purchase's checkout. */
        subjectId?: string | null;
    },
    alongside: readonly Alongside[] = [],
): Promise<Written> {
    // The sign-up grant comes first in every ledger, so it never reads as
    // newer than what was granted after it.
    if (input.reason !== SIGNUP_REASON) await ledgerOf(db, input.holderId);
    return write(
        db,
        input.holderId,
        input.key,
        () => ({
            kind: "grant",
            credits: input.credits,
            lotCredits: input.credits,
            expiresAt: input.expiresAt,
            reason: input.reason,
            subjectId: input.subjectId ?? null,
        }),
        alongside,
    );
}

/**
 * Closes a lot early, taking whatever is left in it: a purchase refunded
 * at the provider. Spent Credits are not clawed back, so the balance never
 * goes negative. A lot closed already writes nothing.
 */
export async function closeLot(
    db: Database,
    input: { lot: LedgerRow & { accountHolderId: string }; key: string },
): Promise<Written | null> {
    try {
        return await write(
            db,
            input.lot.accountHolderId,
            input.key,
            (rows) => {
                const plan = planClose(rows, input.lot.id);
                if (!plan) throw new NothingToClose();
                return {
                    kind: "expiry",
                    credits: plan.credits,
                    draws: plan.draws,
                    reason: PURCHASE_REFUND_REASON,
                    subjectId: input.lot.subjectId,
                };
            },
            [],
        );
    } catch (error) {
        if (error instanceof NothingToClose) return null;
        throw error;
    }
}

class NothingToClose extends Error {}

/**
 * Spends Credits on a product, drawing from the lots that expire soonest.
 * Refused with `NotEnoughCreditsError` — writing nothing, the caller's
 * statements included — when the balance does not cover it.
 */
export async function spend(
    db: Database,
    input: {
        holderId: string;
        product: Product;
        credits: number;
        /** What it pays for: a Story's id. */
        subjectId: string;
        key: string;
        now?: Date;
    },
    alongside: readonly Alongside[] = [],
): Promise<Written> {
    await ledgerOf(db, input.holderId);
    return write(
        db,
        input.holderId,
        input.key,
        (rows) => {
            const plan = planSpend(
                rows,
                input.credits,
                input.now ?? new Date(),
            );
            if (!plan.ok) throw new NotEnoughCreditsError(plan);
            return {
                kind: "spend",
                credits: input.credits,
                draws: plan.draws,
                reason: input.product,
                subjectId: input.subjectId,
            };
        },
        alongside,
    );
}

/**
 * Gives a spend back in full, into the lots it came from (a lot that has
 * since expired comes back as a fresh one for thirty days). A spend given
 * back already, or none, writes nothing but the caller's statements still
 * need committing, so they are run on their own.
 */
export async function refund(
    db: Database,
    input: {
        spend: LedgerRow & { accountHolderId: string };
        key: string;
        now?: Date;
    },
    alongside: readonly Alongside[] = [],
): Promise<Written | null> {
    const { spend: spent } = input;
    try {
        return await write(
            db,
            spent.accountHolderId,
            input.key,
            (rows) => {
                const plan = planRefund(
                    rows,
                    spent.id,
                    input.now ?? new Date(),
                );
                if (!plan) throw new NothingToRefund();
                return {
                    kind: "refund",
                    credits: plan.credits,
                    lotCredits: plan.lotCredits,
                    expiresAt: plan.expiresAt,
                    draws: plan.draws,
                    refundOf: spent.id,
                    reason: spent.reason,
                    subjectId: spent.subjectId,
                };
            },
            alongside,
        );
    } catch (error) {
        if (!(error instanceof NothingToRefund)) throw error;
        if (alongside.length > 0) {
            await db.batch(alongside as [Alongside, ...Alongside[]]);
        }
        return null;
    }
}

class NothingToRefund extends Error {}

/**
 * Gives back every charge on a subject not given back already — a failure
 * on Bramble's side — in the same transaction as the caller's statements
 * that record the failure. With nothing owed, the statements are run on
 * their own. Keyed by the spend, so a re-run gives nothing back twice.
 *
 * `product` narrows it to one kind of charge: a Film's failed animation
 * gives back the Animate charge and keeps the Storyboard's (SM19).
 */
export async function refundAllOn(
    db: Database,
    subjectId: string,
    alongside: readonly Alongside[],
    product?: Product,
): Promise<number> {
    const owed = (await unrefundedSpendsOn(db, subjectId)).filter(
        (spent) => product === undefined || spent.reason === product,
    );
    if (owed.length === 0) {
        if (alongside.length > 0) {
            await db.batch(alongside as [Alongside, ...Alongside[]]);
        }
        return 0;
    }
    let returned = 0;
    for (const [index, spent] of owed.entries()) {
        const done = await refund(
            db,
            { spend: spent, key: `refund:${spent.id}` },
            index === 0 ? alongside : [],
        );
        if (done?.written) returned += done.entry.credits;
    }
    return returned;
}

/**
 * The spends on a subject that have not been given back, oldest first:
 * what a failure on Bramble's side owes the Guardian.
 */
export async function unrefundedSpendsOn(
    db: Database,
    subjectId: string,
): Promise<Array<LedgerRow & { accountHolderId: string }>> {
    const rows = await db
        .select()
        .from(creditLedger)
        .where(eq(creditLedger.subjectId, subjectId))
        .orderBy(asc(creditLedger.createdAt), asc(creditLedger.sequence));
    const refunded = new Set(
        rows.filter((row) => row.kind === "refund").map((row) => row.refundOf),
    );
    return rows.filter((row) => row.kind === "spend" && !refunded.has(row.id));
}

/**
 * The attempt a charge on a subject belongs to now: one past every charge
 * given back. A charge not given back is still the current attempt's, so
 * asking again under its key pays nothing twice.
 */
export async function attemptOn(
    db: Database,
    subjectId: string,
): Promise<number> {
    const refunds = await db
        .select({ id: creditLedger.id })
        .from(creditLedger)
        .where(
            and(
                eq(creditLedger.subjectId, subjectId),
                eq(creditLedger.kind, "refund"),
            ),
        );
    return refunds.length + 1;
}

/** How many spends a subject has had: its attempts so far. */
export async function spendCountOn(
    db: Database,
    subjectId: string,
    product?: Product,
): Promise<number> {
    const rows = await db
        .select({ id: creditLedger.id })
        .from(creditLedger)
        .where(
            and(
                eq(creditLedger.subjectId, subjectId),
                eq(creditLedger.kind, "spend"),
                ...(product ? [eq(creditLedger.reason, product)] : []),
            ),
        );
    return rows.length;
}
