import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@bramble/db";
import * as schema from "@bramble/db/schema/auth";
import { polar, checkout, portal } from "@polar-sh/better-auth";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";

import { createPolarClient, PRO_PRODUCT_ID } from "./lib/payments";

export type AuthConfig = {
    BETTER_AUTH_URL: string;
    BETTER_AUTH_SECRET: string;
    POLAR_ACCESS_TOKEN: string;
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

export function createAuth(env: AuthConfig, database: Database) {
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
                        // The same product the tier reader checks for (S12).
                        products: [{ productId: PRO_PRODUCT_ID, slug: "pro" }],
                        successUrl: env.POLAR_SUCCESS_URL,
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
    PRO_PRODUCT_ID,
    type FakePayments,
    type Payments,
} from "./lib/payments";
