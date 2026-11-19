import type { JobsConfig } from "./config";

/**
 * Options the application's job route passes to Inngest's framework handler.
 *
 * **Signature verification is mandatory in every environment except local
 * development.** An unauthenticated job endpoint lets anyone run our
 * functions, at our expense, against our database.
 */
export type ServeGuardResult = {
    signingKey: string | undefined;
};

export function serveGuard(config: JobsConfig): ServeGuardResult {
    if (config.INNGEST_ALLOW_UNSIGNED) {
        // Local development only. The application derives this flag from
        // NODE_ENV; it is never true in a deployed environment.
        return { signingKey: undefined };
    }

    if (
        !config.INNGEST_SIGNING_KEY ||
        config.INNGEST_SIGNING_KEY.length === 0
    ) {
        throw new Error(
            "INNGEST_SIGNING_KEY is required. Signature verification is mandatory outside local development: an unsigned job endpoint lets anyone run our functions at our expense.",
        );
    }

    return { signingKey: config.INNGEST_SIGNING_KEY };
}
