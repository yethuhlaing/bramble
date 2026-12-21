import { PaymentSignatureError } from "@bramble/auth";
import { rejectedPaymentEvent } from "@bramble/db/schema/credit";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { spend } from "../credits";
import { addMonths } from "../credits/purchases";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * Purchases grant Credits (SM11), through the one seam: the fake provider
 * hands out signed deliveries of its events, the harness delivers them
 * through the same entry point the real webhook calls, and the account
 * summary says what the Guardian now has.
 *
 * Every Guardian here starts where a new one does: the 20 sign-up Credits,
 * which never expire.
 */

const DAY = 24 * 60 * 60 * 1000;
const fromNow = (days: number) => new Date(Date.now() + days * DAY);

describe("Purchases grant Credits (SM11)", () => {
    let h: AuthedHarness;

    afterEach(() => h?.reset());

    const credits = async () => (await h.caller.account.summary()).credits;

    /** Spends straight from the ledger, as a charge would. */
    const spendCredits = (amount: number) =>
        spend(h.db, {
            holderId: h.userId,
            product: "short_book",
            credits: amount,
            subjectId: `story-${crypto.randomUUID()}`,
            key: `test-spend:${crypto.randomUUID()}`,
        });

    it("a paid order for the 100 pack raises the balance by 100, expiring twelve months on", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const paidAt = new Date();

        const outcome = await h.deliverPayment(
            h.payments.paidOrder({
                accountHolderId: h.userId,
                purchase: "pack_100",
                paidAt,
            }),
        );

        expect(outcome).toEqual({ outcome: "granted", credits: 100 });
        const after = await credits();
        expect(after.balance).toBe(120);
        expect(after.soonestExpiry).toEqual({
            at: addMonths(paidAt, 12),
            credits: 100,
        });
        expect(after.history[0]).toMatchObject({
            kind: "granted",
            credits: 100,
            label: "Pack of 100 Credits",
            expiresAt: addMonths(paidAt, 12),
        });
    });

    it("a plan period grants 150 until the end of the following period; the next period grants 150 more while the first month's remainder still counts", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const first = { start: fromNow(-40), end: fromNow(-10) };
        const second = { start: first.end, end: fromNow(20) };

        await h.deliverPayment(
            h.payments.paidOrder({
                accountHolderId: h.userId,
                purchase: "plan_150",
                paidAt: first.start,
                period: first,
            }),
        );
        const firstMonth = await credits();
        expect(firstMonth.history[0]).toMatchObject({
            kind: "granted",
            credits: 150,
            label: "Monthly plan, 150 Credits",
            expiresAt: addMonths(first.end, 1),
        });
        expect(firstMonth.subscriber).toBe(true);

        // Spent from the month's Credits first: they expire soonest.
        await spendCredits(100);

        await h.deliverPayment(
            h.payments.paidOrder({
                accountHolderId: h.userId,
                purchase: "plan_150",
                paidAt: second.start,
                period: second,
            }),
        );
        const secondMonth = await credits();
        expect(secondMonth.balance).toBe(20 + 50 + 150);
        expect(secondMonth.soonestExpiry).toEqual({
            at: addMonths(first.end, 1),
            credits: 50,
        });
        expect(secondMonth.history[0]).toMatchObject({
            kind: "granted",
            credits: 150,
            expiresAt: addMonths(second.end, 1),
        });
    });

    it("delivering the same event twice grants once", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const delivery = h.payments.paidOrder({
            accountHolderId: h.userId,
            purchase: "pack_300",
        });

        const outcomes = [
            await h.deliverPayment(delivery),
            await h.deliverPayment(delivery),
        ];

        expect(outcomes).toEqual([
            { outcome: "granted", credits: 300 },
            { outcome: "duplicate" },
        ]);
        expect((await credits()).balance).toBe(320);
    });

    it("refunding an order of which 30 were spent removes the other 70, and the balance is what the other lots hold", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const order = h.payments.paidOrder({
            accountHolderId: h.userId,
            purchase: "pack_100",
        });
        await h.deliverPayment(order);
        await spendCredits(30);
        expect((await credits()).balance).toBe(90);

        const refund = h.payments.refundedOrder({
            accountHolderId: h.userId,
            orderId: order.orderId,
        });
        const outcome = await h.deliverPayment(refund);

        expect(outcome).toEqual({ outcome: "closed", credits: 70 });
        const after = await credits();
        expect(after.balance).toBe(20);
        expect(after.soonestExpiry).toBeNull();
        expect(after.history[0]).toMatchObject({
            kind: "expired",
            credits: 70,
            label: "Purchase refunded",
        });
        // Delivered again, the refund takes nothing more.
        expect(await h.deliverPayment(refund)).toEqual({
            outcome: "duplicate",
        });
        expect((await credits()).balance).toBe(20);
    });

    it("refunding an order whose Credits are all spent changes nothing", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const order = h.payments.paidOrder({
            accountHolderId: h.userId,
            purchase: "pack_100",
        });
        await h.deliverPayment(order);
        await spendCredits(100);
        const before = await credits();
        expect(before.balance).toBe(20);

        await h.deliverPayment(
            h.payments.refundedOrder({
                accountHolderId: h.userId,
                orderId: order.orderId,
            }),
        );

        const after = await credits();
        expect(after.balance).toBe(20);
        expect(after.history).toEqual(before.history);
    });

    it("a delivery with a bad signature grants nothing", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const forged = h.payments.forged(
            h.payments.paidOrder({
                accountHolderId: h.userId,
                purchase: "pack_300",
            }),
        );

        await expect(h.deliverPayment(forged)).rejects.toBeInstanceOf(
            PaymentSignatureError,
        );
        expect((await credits()).balance).toBe(20);
    });

    it("an order for a product Bramble does not sell, or for an Account Holder it does not know, is recorded as rejected and grants nothing", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const unknownProduct = h.payments.paidOrder({
            accountHolderId: h.userId,
            purchase: "pack_100",
            productId: "someone-elses-product",
        });
        const stranger = crypto.randomUUID();
        const unknownHolder = h.payments.paidOrder({
            accountHolderId: stranger,
            purchase: "pack_100",
        });

        expect(await h.deliverPayment(unknownProduct)).toEqual({
            outcome: "rejected",
            reason: "unknown_product",
        });
        expect(await h.deliverPayment(unknownHolder)).toEqual({
            outcome: "rejected",
            reason: "unknown_account_holder",
        });
        // Delivered again, still one record each.
        await h.deliverPayment(unknownHolder);

        expect((await credits()).balance).toBe(20);
        const recorded = await h.db
            .select()
            .from(rejectedPaymentEvent)
            .where(eq(rejectedPaymentEvent.orderId, unknownHolder.orderId));
        expect(recorded).toEqual([
            expect.objectContaining({
                eventType: "order_paid",
                reason: "unknown_account_holder",
                accountHolderId: stranger,
            }),
        ]);
        const [product] = await h.db
            .select()
            .from(rejectedPaymentEvent)
            .where(eq(rejectedPaymentEvent.orderId, unknownProduct.orderId));
        expect(product).toMatchObject({
            reason: "unknown_product",
            productId: "someone-elses-product",
        });
    });

    it("tells the page checkout returns to when a checkout's Credits have landed", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const order = h.payments.paidOrder({
            accountHolderId: h.userId,
            purchase: "pack_100",
            checkoutId: "checkout-landing",
        });

        expect(
            await h.caller.account.purchase({ checkoutId: "checkout-landing" }),
        ).toEqual({ landed: false, credits: null, balance: 20 });

        await h.deliverPayment(order);

        expect(
            await h.caller.account.purchase({ checkoutId: "checkout-landing" }),
        ).toEqual({ landed: true, credits: 100, balance: 120 });
    });
});
