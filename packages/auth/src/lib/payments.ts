import { createHmac, timingSafeEqual } from "node:crypto";

import { createPolarCore, errors, webhooks } from "@polar-sh/sdk/2026-10";
import { deleteExternalCustomers } from "@polar-sh/sdk/2026-10/services/customers";

/**
 * The payment provider (Polar, still in sandbox), as Bramble sees it.
 *
 * The provider sells; the Credit ledger records what was granted and is the
 * truth about what an Account Holder can make and whether they are paid
 * (SM11, SM12). Nothing here is asked on a request path: the provider's
 * events arrive once, are verified here, and are turned into ledger writes
 * by `@bramble/api`'s payment entry point.
 *
 * The Polar customer is keyed by the Better Auth user id (`external_id`,
 * written by `createCustomerOnSignUp` in the auth plugin), so every event
 * names its Account Holder by our own id.
 */

/**
 * What Bramble sells: two packs of Credits and two monthly plans. Each is
 * also the slug the checkout is opened with. What each grants lives beside
 * the price table in `@bramble/api`; which provider product each is lives
 * in configuration.
 */
export const PURCHASES = ["pack_100", "pack_300", "plan_150", "plan_320"] as const;
export type Purchase = (typeof PURCHASES)[number];

/** The provider's product id for each purchase. */
export type PurchaseProductIds = Record<Purchase, string>;

export type PaymentsConfig = {
    POLAR_ACCESS_TOKEN: string;
    POLAR_WEBHOOK_SECRET: string;
    POLAR_PRODUCT_PACK_100: string;
    POLAR_PRODUCT_PACK_300: string;
    POLAR_PRODUCT_PLAN_150: string;
    POLAR_PRODUCT_PLAN_320: string;
};

/**
 * The four product ids, read from configuration and from nowhere else.
 * Placeholders until launch, when the real products are created.
 */
export function purchaseProductIds(
    config: Pick<
        PaymentsConfig,
        | "POLAR_PRODUCT_PACK_100"
        | "POLAR_PRODUCT_PACK_300"
        | "POLAR_PRODUCT_PLAN_150"
        | "POLAR_PRODUCT_PLAN_320"
    >,
): PurchaseProductIds {
    return {
        pack_100: config.POLAR_PRODUCT_PACK_100,
        pack_300: config.POLAR_PRODUCT_PACK_300,
        plan_150: config.POLAR_PRODUCT_PLAN_150,
        plan_320: config.POLAR_PRODUCT_PLAN_320,
    };
}

/** One delivery of a provider event, exactly as it arrived. */
export type PaymentDelivery = {
    body: string;
    headers: Record<string, string>;
};

/**
 * A provider event, in Bramble's terms. Only paid orders and refunds move
 * Credits; everything else the provider sends is `ignored`.
 */
export type PaymentEvent =
    | {
          type: "order_paid";
          orderId: string;
          /** Null when the provider's customer carries no Bramble id. */
          accountHolderId: string | null;
          /** Null when the product is not one Bramble sells. */
          purchase: Purchase | null;
          productId: string | null;
          /** The checkout that bought it; none for a plan's renewal. */
          checkoutId: string | null;
          paidAt: Date;
          /** The subscription period this order pays for, on a plan. */
          period: { start: Date; end: Date } | null;
      }
    | {
          type: "order_refunded";
          orderId: string;
          accountHolderId: string | null;
      }
    | { type: "ignored"; providerType: string };

/** A delivery that is not the provider's: its signature does not verify. */
export class PaymentSignatureError extends Error {
    constructor() {
        super("The payment event's signature does not verify");
        this.name = "PaymentSignatureError";
    }
}

export type Payments = {
    /**
     * Verifies a delivery is the provider's and reads what it says. Throws
     * `PaymentSignatureError` when it is not.
     */
    readEvent(delivery: PaymentDelivery): Promise<PaymentEvent>;
    /** Deletes their Polar customer, so the email can sign up again. */
    forgetAccountHolder(accountHolderId: string): Promise<void>;
};

export function createPolarClient(config: { POLAR_ACCESS_TOKEN: string }) {
    return createPolarCore({
        accessToken: config.POLAR_ACCESS_TOKEN,
        environment: "sandbox",
    });
}

/** The provider's event, as far as reading it needs. */
type ProviderEvent = { type: string; timestamp: string; data: unknown };

type ProviderOrder = {
    id: string;
    created_at: string;
    product_id: string | null;
    checkout_id: string | null;
    customer: { external_id: string | null };
    subscription: {
        current_period_start: string;
        current_period_end: string;
    } | null;
};

/**
 * Reads a verified provider event into Bramble's terms. Shared by the real
 * provider and the fake, so both are read the same way.
 */
export function toPaymentEvent(
    event: ProviderEvent,
    productIds: PurchaseProductIds,
): PaymentEvent {
    if (event.type !== "order.paid" && event.type !== "order.refunded") {
        return { type: "ignored", providerType: event.type };
    }
    const order = event.data as ProviderOrder;
    const accountHolderId = order.customer.external_id ?? null;
    if (event.type === "order.refunded") {
        return { type: "order_refunded", orderId: order.id, accountHolderId };
    }
    const purchase =
        PURCHASES.find((p) => productIds[p] === order.product_id) ?? null;
    return {
        type: "order_paid",
        orderId: order.id,
        accountHolderId,
        purchase,
        productId: order.product_id,
        checkoutId: order.checkout_id,
        paidAt: new Date(order.created_at),
        period: order.subscription
            ? {
                  start: new Date(order.subscription.current_period_start),
                  end: new Date(order.subscription.current_period_end),
              }
            : null,
    };
}

export function createPayments(config: PaymentsConfig): Payments {
    const client = createPolarClient(config);
    const deleteCustomer = deleteExternalCustomers(client);
    const productIds = purchaseProductIds(config);
    return {
        async readEvent({ body, headers }) {
            try {
                const event = await webhooks.validateEvent(
                    body,
                    headers,
                    config.POLAR_WEBHOOK_SECRET,
                );
                return toPaymentEvent(event, productIds);
            } catch (error) {
                if (error instanceof webhooks.PolarWebhookVerificationError) {
                    throw new PaymentSignatureError();
                }
                if (error instanceof webhooks.PolarWebhookUnknownTypeError) {
                    return {
                        type: "ignored",
                        providerType: error.eventType ?? "unknown",
                    };
                }
                throw error;
            }
        },
        async forgetAccountHolder(accountHolderId) {
            try {
                await deleteCustomer(accountHolderId);
            } catch (error) {
                if (error instanceof errors.ResourceNotFound) return;
                throw error;
            }
        },
    };
}

/** Product ids the fake sells under: stand-ins, like the real ones today. */
export const FAKE_PRODUCT_IDS: PurchaseProductIds = {
    pack_100: "fake-product-pack-100",
    pack_300: "fake-product-pack-300",
    plan_150: "fake-product-plan-150",
    plan_320: "fake-product-plan-320",
};

export type FakePayments = Payments & {
    /**
     * A paid order, signed as the provider would sign it. `productId`
     * overrides the purchase's, for a product Bramble does not sell.
     */
    paidOrder(order: {
        accountHolderId: string | null;
        purchase: Purchase;
        orderId?: string;
        productId?: string;
        checkoutId?: string | null;
        paidAt?: Date;
        /** A plan's subscription period; omitted for a pack. */
        period?: { start: Date; end: Date };
    }): PaymentDelivery & { orderId: string };
    /** A refund of an order, signed as the provider would sign it. */
    refundedOrder(order: {
        accountHolderId: string | null;
        orderId: string;
    }): PaymentDelivery;
    /** The same delivery with a signature the provider never made. */
    forged(delivery: PaymentDelivery): PaymentDelivery;
    /** Whether this Account Holder's provider customer was deleted. */
    wasForgotten(accountHolderId: string): boolean;
    /** Simulates Polar being down: every call to it throws. */
    setUnreachable(unreachable: boolean): void;
    reset(): void;
};

const FAKE_SECRET = "fake-polar-webhook-secret";
const SIGNATURE_HEADER = "webhook-signature";

function fakeSignature(body: string): string {
    return createHmac("sha256", FAKE_SECRET).update(body).digest("base64");
}

function signed(event: ProviderEvent): PaymentDelivery {
    const body = JSON.stringify(event);
    return { body, headers: { [SIGNATURE_HEADER]: fakeSignature(body) } };
}

function verifiesAsFake({ body, headers }: PaymentDelivery): boolean {
    const given = Buffer.from(headers[SIGNATURE_HEADER] ?? "");
    const expected = Buffer.from(fakeSignature(body));
    return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The provider, faked: it hands out signed deliveries of the three events
 * Bramble acts on, which a test delivers through the same entry point the
 * real webhook calls — as many times as it likes.
 */
export function createFakePayments(): FakePayments {
    let unreachable = false;
    const forgotten = new Set<string>();
    const reachable = () => {
        if (unreachable) throw new Error("Polar is unreachable");
    };
    return {
        async readEvent(delivery) {
            if (!verifiesAsFake(delivery)) throw new PaymentSignatureError();
            return toPaymentEvent(
                JSON.parse(delivery.body) as ProviderEvent,
                FAKE_PRODUCT_IDS,
            );
        },
        async forgetAccountHolder(accountHolderId) {
            reachable();
            forgotten.add(accountHolderId);
        },
        wasForgotten(accountHolderId) {
            return forgotten.has(accountHolderId);
        },
        paidOrder(order) {
            const orderId = order.orderId ?? `order-${crypto.randomUUID()}`;
            const paidAt = order.paidAt ?? new Date();
            const data: ProviderOrder = {
                id: orderId,
                created_at: paidAt.toISOString(),
                product_id: order.productId ?? FAKE_PRODUCT_IDS[order.purchase],
                checkout_id:
                    order.checkoutId === undefined
                        ? `checkout-${orderId}`
                        : order.checkoutId,
                customer: { external_id: order.accountHolderId },
                subscription: order.period
                    ? {
                          current_period_start: order.period.start.toISOString(),
                          current_period_end: order.period.end.toISOString(),
                      }
                    : null,
            };
            return {
                ...signed({
                    type: "order.paid",
                    timestamp: paidAt.toISOString(),
                    data,
                }),
                orderId,
            };
        },
        refundedOrder(order) {
            return signed({
                type: "order.refunded",
                timestamp: new Date().toISOString(),
                data: {
                    id: order.orderId,
                    customer: { external_id: order.accountHolderId },
                },
            });
        },
        forged(delivery) {
            return {
                body: delivery.body,
                headers: {
                    ...delivery.headers,
                    [SIGNATURE_HEADER]: fakeSignature(`${delivery.body}forged`),
                },
            };
        },
        setUnreachable(value) {
            unreachable = value;
        },
        reset() {
            unreachable = false;
            forgotten.clear();
        },
    };
}
