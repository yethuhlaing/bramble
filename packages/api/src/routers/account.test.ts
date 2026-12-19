import { describe, expect, it } from "vitest";

import { createAuthedHarness } from "../testing/fixtures";

describe("account.delete", () => {
    it("forgets the Account Holder at Polar", async () => {
        const guardian = await createAuthedHarness();
        guardian.payments.setUnlocked(guardian.userId);

        await guardian.caller.account.delete();

        expect(await guardian.payments.hasUnlocked(guardian.userId)).toBe(false);
    });
});
