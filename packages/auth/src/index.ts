import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@bramble/db";
import * as schema from "@bramble/db/schema/auth";
import { polar, checkout, portal } from "@polar-sh/better-auth";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";

import {
    createPolarClient,
    PURCHASES,
    purchaseProductIds,
    type PaymentsConfig,
} from "./lib/payments";

export type AuthConfig = PaymentsConfig & {
    BETTER_AUTH_URL: string;
    BETTER_AUTH_SECRET: string;
    POLAR_SUCCESS_URL: string;
    /**
     * Google OAuth credentials. Both empty means the provider is off and
     * email/password is the only way in, which is what local development
     * runs on. One of the two filled is a configuration mistake rather than
     * a usable half-state, so it is also treated as off.
     */
    GOOGLE_CLIENT_ID?: string | undefined;
    GOOGLE_CLIENT_SECRET?: string | undefined;
};

/**
 * Whether Google sign-in is configured.
 *
 * The browser needs the same answer to decide whether to draw the button, and
 * it cannot read the server's secret, so the check lives here and is exported
 * for the route that reports it.
 */
export function hasGoogleOAuth(env: AuthConfig): boolean {
    return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/**
 * Where checkout returns, carrying the checkout's id (Polar fills in
 * `{CHECKOUT_ID}`), so the page can tell when that purchase's Credits land.
 */
export function checkoutSuccessUrl(base: string): string {
    return `${base}${base.includes("?") ? "&" : "?"}checkout_id={CHECKOUT_ID}`;
}

export function createAuth(env: AuthConfig, database: Database) {
    const productIds = purchaseProductIds(env);
    return betterAuth({
        database: drizzleAdapter(database, {
            provider: "pg",
            schema,
        }),
        trustedOrigins: [env.BETTER_AUTH_URL],
        emailAndPassword: { enabled: true },
        ...(hasGoogleOAuth(env)
            ? {
                  socialProviders: {
                      google: {
                          clientId: env.GOOGLE_CLIENT_ID as string,
                          clientSecret: env.GOOGLE_CLIENT_SECRET as string,
                      },
                  },
              }
            : {}),
        secret: env.BETTER_AUTH_SECRET,
        baseURL: env.BETTER_AUTH_URL,
        plugins: [
            polar({
                client: createPolarClient(env),
                createCustomerOnSignUp: true,
                use: [
                    checkout({
                        // The four things Bramble sells (SM11), each opened
                        // by its own slug.
                        products: PURCHASES.map((slug) => ({
                            productId: productIds[slug],
                            slug,
                        })),
                        successUrl: checkoutSuccessUrl(env.POLAR_SUCCESS_URL),
                        authenticatedUsersOnly: true,
                    }),
                    portal(),
                ],
            }),
            nextCookies(),
        ],
    });
}

export type Session = ReturnType<typeof createAuth>["$Infer"]["Session"];

export {
    createFakePayments,
    createPayments,
    FAKE_PRODUCT_IDS,
    PaymentSignatureError,
    PURCHASES,
    type FakePayments,
    type PaymentDelivery,
    type PaymentEvent,
    type Payments,
    type PaymentsConfig,
    type Purchase,
} from "./lib/payments";
