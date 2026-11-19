import { waitlist } from "@bramble/db/schema/waitlist";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { createHarness, type Harness } from "../testing/harness";

/**
 * W2 — the pre-launch Waitlist. A Waitlist entry is not an account and is
 * linked to no Child (GLOSSARY), so this is the one public write in the API.
 *
 * Joining twice is a parent re-submitting the same form, not an error: the
 * second call is a success that leaves one row.
 */
describe("waitlist.join", () => {
    let h: Harness;

    beforeAll(async () => {
        h = createHarness();
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    it("stores a new email as one row", async () => {
        const email = `new-${crypto.randomUUID()}@test.invalid`;

        await h.caller.waitlist.join({ email });

        const rows = await h.db
            .select()
            .from(waitlist)
            .where(eq(waitlist.email, email));
        expect(rows).toHaveLength(1);
    });

    it("treats a repeat of the same email as success without a second row", async () => {
        const email = `repeat-${crypto.randomUUID()}@test.invalid`;

        await h.caller.waitlist.join({ email });
        await expect(h.caller.waitlist.join({ email })).resolves.toBeDefined();

        const rows = await h.db
            .select()
            .from(waitlist)
            .where(eq(waitlist.email, email));
        expect(rows).toHaveLength(1);
    });

    it("rejects an address that is not an email", async () => {
        await expect(
            h.caller.waitlist.join({ email: "not-an-email" }),
        ).rejects.toThrow();
    });
});
