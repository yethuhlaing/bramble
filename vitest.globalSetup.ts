import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { config } from "dotenv";
import { Client } from "pg";

/**
 * Brings the test database up to the current schema, once per run.
 *
 * This uses the plain Postgres wire protocol rather than the Neon HTTP driver
 * the tests themselves use. DDL is the one thing where the driver genuinely
 * does not matter, and `drizzle-kit push` cannot reach a local Postgres
 * through the HTTP proxy.
 *
 * Everything is dropped first. A test suite that inherits rows from the last
 * run is a suite whose failures depend on what ran yesterday.
 */

const MIGRATIONS_DIR = join(
    import.meta.dirname,
    "packages",
    "db",
    "src",
    "migrations",
);

export default async function setup(): Promise<void> {
    config({ path: ".env.test", quiet: true });

    const connectionString = process.env.TEST_DATABASE_URL;
    if (!connectionString) {
        throw new Error(
            [
                "TEST_DATABASE_URL is not set, and the test suite runs against a real Postgres.",
                "",
                "  pnpm test:db:up",
                "",
                "A mock database would not catch the things these tests exist to catch:",
                "scoping, constraints and cascade deletes.",
            ].join("\n"),
        );
    }

    const client = new Client({ connectionString });
    await client.connect();

    try {
        await client.query("drop schema if exists public cascade");
        await client.query("create schema public");

        const entries = await readdir(MIGRATIONS_DIR, { withFileTypes: true });
        const versions = entries
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name)
            .sort();

        if (versions.length === 0) {
            throw new Error(
                `No migrations found in ${MIGRATIONS_DIR}. Run \`pnpm db:generate\` first.`,
            );
        }

        for (const version of versions) {
            const sql = await readFile(
                join(MIGRATIONS_DIR, version, "migration.sql"),
                "utf8",
            );
            await client.query(sql);
        }
    } finally {
        await client.end();
    }
}
