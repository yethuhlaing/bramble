import { createPolarCore, errors } from "@polar-sh/sdk/2026-10";
import { deleteExternalCustomers } from "@polar-sh/sdk/2026-10/services/customers";
import { createOrdersService } from "@polar-sh/sdk/2026-10/services/orders";

/**
 * Payment state lives in Polar and ONLY in Polar (S12): there is no tier or
 * purchase column in our database, so a refund or a support-desk grant takes
 * effect without a data migration. Everything our API needs to know is this
 * one question, asked through the `Payments` interface on the context.
 *
 * The Polar customer is keyed by the Better Auth user id (`externalId`,
 * written by `createCustomerOnSignUp` in the auth plugin), so the lookup
 * needs nothing but the Account Holder's id.
 */

/**
 * The one-off unlock product the checkout sells (`authClient.checkout({slug:
 * "pro"})`, W7). Sandbox placeholder: flipping the real Polar product id is a
 * launch task.
 */
export const PRO_PRODUCT_ID = "your-product-id";

export type Payments = {
    /** Has this Account Holder completed the one-off unlock? */
    hasUnlocked(accountHolderId: string): Promise<boolean>;
    /** Deletes their Polar customer, so the email can sign up again. */
    forgetAccountHolder(accountHolderId: string): Promise<void>;
};

export function createPolarClient(config: { POLAR_ACCESS_TOKEN: string }) {
    return createPolarCore({
        accessToken: config.POLAR_ACCESS_TOKEN,
        environment: "sandbox",
    });
}

/** The real reader: a paid Polar order for the unlock product. */
export function createPayments(config: {
    POLAR_ACCESS_TOKEN: string;
}): Payments {
    const client = createPolarClient(config);
    const orders = createOrdersService(client);
    const deleteCustomer = deleteExternalCustomers(client);
    return {
        async hasUnlocked(accountHolderId) {
            const result = await orders.list({
                external_customer_id: accountHolderId,
                product_id: PRO_PRODUCT_ID,
                status: "paid",
                limit: 1,
            });
            return result.items.length > 0;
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

export type FakePayments = Payments & {
    /** Marks the Account Holder as having completed the one-off unlock. */
    setUnlocked(accountHolderId: string): void;
    /** Simulates Polar being down: every read throws. */
    setUnreachable(unreachable: boolean): void;
    reset(): void;
};

export function createFakePayments(): FakePayments {
    const unlocked = new Set<string>();
    let unreachable = false;
    return {
        async hasUnlocked(accountHolderId) {
            if (unreachable) {
                throw new Error("Polar is unreachable");
            }
            return unlocked.has(accountHolderId);
        },
        async forgetAccountHolder(accountHolderId) {
            if (unreachable) {
                throw new Error("Polar is unreachable");
            }
            unlocked.delete(accountHolderId);
        },
        setUnlocked(accountHolderId) {
            unlocked.add(accountHolderId);
        },
        setUnreachable(value) {
            unreachable = value;
        },
        reset() {
            unlocked.clear();
            unreachable = false;
        },
    };
}
