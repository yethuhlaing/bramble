import type { PaymentDelivery, PaymentEvent } from "@bramble/auth";
import { user } from "@bramble/db/schema/auth";
import {
    rejectedPaymentEvent,
    type RejectedPaymentReason,
} from "@bramble/db/schema/credit";
import { eq } from "drizzle-orm";

import type { Context } from "./context";
import { closeLot, entryByKey, grant } from "./credits";
import { PURCHASE_OFFERS } from "./credits/prices";
import { purchaseExpiry } from "./credits/purchases";

/**
 * Purchases grant Credits (SM11): the one entry point the provider's events
 * arrive through. The real webhook route calls it; so does the fake
 * provider in tests.
 *
 * A delivery is verified as the provider's (`ctx.payments.readEvent`
 * throws `PaymentSignatureError` otherwise) and two of its events move
 * Credits:
 *
 *   - a **paid order** grants what was bought: a pack for twelve months, a
 *     plan's month until the end of the month after;
 *   - a **refunded order** closes the lot that order granted, taking what
 *     is left of it. Spent Credits are not clawed back.
 *
 * Every write is keyed by the provider's order, so a repeat delivery
 * writes nothing. An event for a product Bramble does not sell, an Account
 * Holder it does not know, or an order that granted nothing is recorded as
 * rejected and grants nothing.
 */

export type PaymentOutcome =
    | { outcome: "granted"; credits: number }
    | { outcome: "closed"; credits: number }
    | { outcome: "duplicate" }
    | { outcome: "rejected"; reason: RejectedPaymentReason }
    | { outcome: "ignored" };

/** The ledger key a purchase's grant is written under. */
export function purchaseGrantKey(orderId: string): string {
    return `purchase:${orderId}`;
}

function purchaseRefundKey(orderId: string): string {
    return `purchase-refund:${orderId}`;
}

type Services = Pick<Context, "db" | "payments">;

async function knownAccountHolder(
    db: Services["db"],
    id: string | null,
): Promise<string | null> {
    if (!id) return null;
    const [row] = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, id))
        .limit(1);
    return row?.id ?? null;
}

async function reject(
    db: Services["db"],
    event: Exclude<PaymentEvent, { type: "ignored" }>,
    reason: RejectedPaymentReason,
): Promise<PaymentOutcome> {
    await db
        .insert(rejectedPaymentEvent)
        .values({
            eventType: event.type,
            orderId: event.orderId,
            reason,
            accountHolderId: event.accountHolderId,
            productId: event.type === "order_paid" ? event.productId : null,
        })
        .onConflictDoNothing();
    return { outcome: "rejected", reason };
}

export async function receivePayment(
    { db, payments }: Services,
    delivery: PaymentDelivery,
): Promise<PaymentOutcome> {
    const event = await payments.readEvent(delivery);
    if (event.type === "ignored") return { outcome: "ignored" };

    if (event.type === "order_refunded") {
        const lot = await entryByKey(db, purchaseGrantKey(event.orderId));
        if (!lot) return reject(db, event, "unknown_order");
        const closed = await closeLot(db, {
            lot,
            key: purchaseRefundKey(event.orderId),
        });
        return closed?.written
            ? { outcome: "closed", credits: closed.entry.credits }
            : { outcome: "duplicate" };
    }

    if (!event.purchase) return reject(db, event, "unknown_product");
    const holderId = await knownAccountHolder(db, event.accountHolderId);
    if (!holderId) return reject(db, event, "unknown_account_holder");

    const { credits } = PURCHASE_OFFERS[event.purchase];
    const granted = await grant(db, {
        holderId,
        credits,
        expiresAt: purchaseExpiry(event.purchase, event),
        reason: event.purchase,
        key: purchaseGrantKey(event.orderId),
        subjectId: event.checkoutId,
    });
    return granted.written
        ? { outcome: "granted", credits }
        : { outcome: "duplicate" };
}
