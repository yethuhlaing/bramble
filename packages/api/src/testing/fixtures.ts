import type { Purchase, Session } from "@bramble/auth";
import type { Database } from "@bramble/db";
import { user } from "@bramble/db/schema/auth";

import { grant } from "../credits";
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
 * Credits an authed fixture is given on top of the sign-up grant, unless a
 * test says otherwise: enough that a test about making things is never
 * about paying for them. A test about Credits passes `credits: 0` and
 * starts where a new Account Holder does.
 */
const FIXTURE_CREDITS = 100_000;

/**
 * A harness whose caller is a signed-in Account Holder backed by a real
 * `user` row. For multiple actors (a Guardian and a stranger), create one
 * authed harness per actor.
 */
export async function createAuthedHarness(
    options: Omit<HarnessOptions, "session"> & {
        name?: string;
        /** Credits granted beyond the sign-up grant. */
        credits?: number;
    } = {},
): Promise<AuthedHarness> {
    const { name, credits = FIXTURE_CREDITS, ...harnessOptions } = options;
    const bootstrap = createHarness();
    const fixture = await createUserFixture(bootstrap.db, { name });
    if (credits > 0) {
        await grant(bootstrap.db, {
            holderId: fixture.userId,
            credits,
            expiresAt: null,
            reason: "test",
            key: `test-fixture:${fixture.userId}`,
        });
    }
    const harness = createHarness({
        ...harnessOptions,
        session: fixture.session,
    });
    return { ...harness, ...fixture };
}

/**
 * The Account Holder buys something (SM11): a paid order delivered through
 * the payment entry point, as the provider's webhook would deliver it. The
 * one way a test makes a Guardian paid (SM12).
 */
export async function buy(
    harness: AuthedHarness,
    purchase: Purchase = "pack_100",
    order: { paidAt?: Date; period?: { start: Date; end: Date } } = {},
) {
    const delivery = harness.payments.paidOrder({
        accountHolderId: harness.userId,
        purchase,
        ...order,
    });
    await harness.deliverPayment(delivery);
    return delivery;
}
