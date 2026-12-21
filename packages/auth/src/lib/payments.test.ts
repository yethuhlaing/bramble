import { describe, expect, it } from "vitest";

import {
    createFakePayments,
    FAKE_PRODUCT_IDS,
    PaymentSignatureError,
    purchaseProductIds,
    toPaymentEvent,
} from "./payments";

/**
 * Reading the provider's events (SM11): which product is which purchase
 * comes from configuration alone, and a delivery that is not the
 * provider's is refused.
 */

const CONFIGURED = purchaseProductIds({
    POLAR_PRODUCT_PACK_100: "prod-a",
    POLAR_PRODUCT_PACK_300: "prod-b",
    POLAR_PRODUCT_PLAN_150: "prod-c",
    POLAR_PRODUCT_PLAN_320: "prod-d",
});

const order = (productId: string | null) => ({
    type: "order.paid",
    timestamp: "2027-01-01T00:00:00Z",
    data: {
        id: "order-1",
        created_at: "2027-01-01T00:00:00Z",
        product_id: productId,
        checkout_id: "checkout-1",
        customer: { external_id: "holder-1" },
        subscription: null,
    },
});

describe("payment events (SM11)", () => {
    it("names the purchase by the product ids in configuration", () => {
        expect(CONFIGURED).toEqual({
            pack_100: "prod-a",
            pack_300: "prod-b",
            plan_150: "prod-c",
            plan_320: "prod-d",
        });
        expect(toPaymentEvent(order("prod-c"), CONFIGURED)).toMatchObject({
            type: "order_paid",
            purchase: "plan_150",
            accountHolderId: "holder-1",
            checkoutId: "checkout-1",
        });
    });

    it("leaves a product it was not configured with unnamed", () => {
        expect(toPaymentEvent(order("prod-z"), CONFIGURED)).toMatchObject({
            purchase: null,
            productId: "prod-z",
        });
    });

    it("ignores every other event", () => {
        expect(
            toPaymentEvent(
                { type: "customer.updated", timestamp: "", data: {} },
                CONFIGURED,
            ),
        ).toEqual({ type: "ignored", providerType: "customer.updated" });
    });

    it("the fake refuses a delivery whose signature it did not make", async () => {
        const payments = createFakePayments();
        const delivery = payments.paidOrder({
            accountHolderId: "holder-1",
            purchase: "pack_100",
        });

        await expect(payments.readEvent(delivery)).resolves.toMatchObject({
            purchase: "pack_100",
            productId: FAKE_PRODUCT_IDS.pack_100,
        });
        await expect(
            payments.readEvent(payments.forged(delivery)),
        ).rejects.toBeInstanceOf(PaymentSignatureError);
        await expect(
            payments.readEvent({
                ...delivery,
                body: delivery.body.replace("holder-1", "holder-2"),
            }),
        ).rejects.toBeInstanceOf(PaymentSignatureError);
    });
});
