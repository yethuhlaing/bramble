import { creditLedger } from "@bramble/db/schema/credit";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { balance, grant, spend } from "../credits";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * The Credit ledger through the seam (SM9): what a Guardian's account
 * summary says, and what the database holds after the ledger's operations
 * — the same module every router and job moves Credits through.
 */

describe("Credits: the ledger, the sign-up grant and the summary (SM9)", () => {
    let h: AuthedHarness;

    afterEach(() => h?.reset());

    async function rows(userId: string) {
        return h.db
            .select()
            .from(creditLedger)
            .where(eq(creditLedger.accountHolderId, userId));
    }

    it("gives a new Account Holder 20 Credits that never expire, shown as one grant", async () => {
        h = await createAuthedHarness({ credits: 0 });

        const { credits } = await h.caller.account.summary();

        expect(credits.balance).toBe(20);
        expect(credits.soonestExpiry).toBeNull();
        expect(credits.history).toHaveLength(1);
        expect(credits.history[0]).toMatchObject({
            kind: "granted",
            credits: 20,
            expiresAt: null,
        });
    });

    it("grants the sign-up Credits once, however often the account is read", async () => {
        h = await createAuthedHarness({ credits: 0 });

        await Promise.all([
            h.caller.account.summary(),
            h.caller.account.summary(),
        ]);
        await h.caller.account.summary();
        await balance(h.db, h.userId);

        expect(await rows(h.userId)).toHaveLength(1);
        expect((await h.caller.account.summary()).credits.balance).toBe(20);
    });

    it("writes one row for two operations with the same idempotency key", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const pack = {
            holderId: h.userId,
            credits: 100,
            expiresAt: null,
            reason: "pack",
            key: `order:${h.userId}:1`,
        };

        const first = await grant(h.db, pack);
        const again = await grant(h.db, pack);

        expect(first.written).toBe(true);
        expect(again).toEqual({ entry: first.entry, written: false });
        const { credits } = await h.caller.account.summary();
        expect(credits.balance).toBe(120);
        expect(
            credits.history.filter((entry) => entry.kind === "granted"),
        ).toHaveLength(2);
    });

    it("lets only one of two concurrent spends that together exceed the balance succeed", async () => {
        h = await createAuthedHarness({ credits: 0 });
        const charge = (n: number) =>
            spend(h.db, {
                holderId: h.userId,
                product: "short_read_along",
                credits: 15,
                subjectId: `story-${n}`,
                key: `test-spend:${h.userId}:${n}`,
            });

        const outcomes = await Promise.allSettled([charge(1), charge(2)]);

        expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(
            1,
        );
        const refused = outcomes.find((o) => o.status === "rejected");
        expect(refused?.reason).toMatchObject({
            code: "PAYMENT_REQUIRED",
            price: 15,
            balance: 5,
            shortBy: 10,
        });
        expect(await balance(h.db, h.userId)).toBe(5);
    });

    it("removes the ledger with the account", async () => {
        h = await createAuthedHarness({ credits: 0 });
        await h.caller.account.summary();
        expect(await rows(h.userId)).toHaveLength(1);

        await h.caller.account.delete();

        expect(await rows(h.userId)).toHaveLength(0);
    });
});
