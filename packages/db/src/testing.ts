import { neonConfig } from "@neondatabase/serverless";

import { createDb, type Database } from "./index";

/**
 * Test database construction.
 *
 * Tests run against a **real Postgres**, not a mock, so scoping, constraints
 * and cascade deletes are testable for real — and against the **same Neon
 * HTTP driver production uses**, so a query that works here works there.
 *
 * Reaching a plain Postgres with that driver takes a local HTTP proxy, which
 * `docker compose -f docker-compose.test.yml up -d` provides. Point
 * `NEON_HTTP_PROXY_URL` at it and the driver talks to Postgres instead of
 * neon.tech; leave it unset and `TEST_DATABASE_URL` is used as an ordinary
 * Neon connection string.
 */

let configured = false;

/** Routes the Neon HTTP driver at a local proxy. Idempotent. */
export function useLocalNeonProxy(proxyUrl: string): void {
    if (configured) return;
    const url = new URL(proxyUrl);
    neonConfig.fetchEndpoint = `${url.origin}/sql`;
    // The local proxy speaks plain HTTP; neon.tech requires TLS.
    neonConfig.useSecureWebSocket = url.protocol === "https:";
    neonConfig.poolQueryViaFetch = true;
    configured = true;
}

export type TestDatabaseEnv = {
    TEST_DATABASE_URL?: string;
    NEON_HTTP_PROXY_URL?: string;
};

export function createTestDb(env: TestDatabaseEnv): Database {
    const url = env.TEST_DATABASE_URL;
    if (!url) {
        throw new Error(
            [
                "TEST_DATABASE_URL is not set, and the test suite runs against a real Postgres.",
                "",
                "Locally:  docker compose -f docker-compose.test.yml up -d",
                "          then set TEST_DATABASE_URL and NEON_HTTP_PROXY_URL as .env.test shows.",
                "",
                "A mock database would not catch the things these tests exist to catch:",
                "scoping, constraints and cascade deletes.",
            ].join("\n"),
        );
    }

    if (env.NEON_HTTP_PROXY_URL) useLocalNeonProxy(env.NEON_HTTP_PROXY_URL);

    return createDb({ DATABASE_URL: url });
}
