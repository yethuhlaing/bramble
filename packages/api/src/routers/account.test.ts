import { describe, expect, it } from "vitest";

import { createAuthedHarness } from "../testing/fixtures";

describe("account.delete", () => {
    it("forgets the Account Holder at Polar", async () => {
        const guardian = await createAuthedHarness();

        await guardian.caller.account.delete();

        expect(guardian.payments.wasForgotten(guardian.userId)).toBe(true);
    });
});
