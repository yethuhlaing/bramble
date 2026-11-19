import type { Session } from "@bramble/auth";
import type { Database } from "@bramble/db";
import { user } from "@bramble/db/schema/auth";

import { createHarness, type Harness, type HarnessOptions } from "./harness";

/**
 * Shared fixtures for caller tests.
 *
 * A protected procedure needs two things: a real `user` row (the FK target
 * for everything an Account Holder touches) and a `Session` object on the
 * context. `createUserFixture` makes both consistent with each other;
 * `createAuthedHarness` is the one-liner most tests want.
 *
 * The database is never cleaned between tests, so every fixture gets a
 * unique id and email. Never assert on global row counts.
 */

export type UserFixture = {
    session: Session;
    userId: string;
};

export async function createUserFixture(
    db: Database,
    options: { name?: string } = {},
): Promise<UserFixture> {
    const id = crypto.randomUUID();
    const name = options.name ?? "Guardian";
    const email = `${id}@test.invalid`;
    const now = new Date();

    await db.insert(user).values({ id, name, email });

    const session = {
        user: {
            id,
            name,
            email,
            emailVerified: false,
            image: null,
            createdAt: now,
            updatedAt: now,
        },
        session: {
            id: crypto.randomUUID(),
            userId: id,
            token: crypto.randomUUID(),
            expiresAt: new Date(Date.now() + 3_600_000),
            createdAt: now,
            updatedAt: now,
            ipAddress: null,
            userAgent: null,
        },
    } as Session;

    return { session, userId: id };
}

export type AuthedHarness = Harness & UserFixture;

/**
 * A harness whose caller is a signed-in Account Holder backed by a real
 * `user` row. For multiple actors (a Guardian and a stranger), create one
 * authed harness per actor.
 */
export async function createAuthedHarness(
    options: Omit<HarnessOptions, "session"> & { name?: string } = {},
): Promise<AuthedHarness> {
    const { name, ...harnessOptions } = options;
    const bootstrap = createHarness();
    const fixture = await createUserFixture(bootstrap.db, { name });
    const harness = createHarness({
        ...harnessOptions,
        session: fixture.session,
    });
    return { ...harness, ...fixture };
}
