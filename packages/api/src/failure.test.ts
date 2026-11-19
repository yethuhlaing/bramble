import { classify } from "@bramble/ai";
import { describe, expect, it } from "vitest";

import { describeFailure, GuardianFacingError } from "./failure";

/** The message the provider actually returns when the balance runs out. */
const DEPLETED =
    "Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.";

describe("provider failures", () => {
    it("treats a depleted balance as terminal, not as a rate limit", () => {
        const error = classify(
            Object.assign(new Error(DEPLETED), { status: 429 }),
        );
        expect(error.kind).toBe("quota_exhausted");
        expect(error.retryable).toBe(false);
    });

    it("keeps a per-minute rate limit retryable", () => {
        const error = classify(
            Object.assign(new Error("Too many requests"), { status: 429 }),
        );
        expect(error.kind).toBe("rate_limit");
        expect(error.retryable).toBe(true);
    });

    it("never puts the provider's words in front of a Guardian", () => {
        const failure = describeFailure(
            classify(Object.assign(new Error(DEPLETED), { status: 429 })),
        );
        expect(failure.reason).not.toMatch(/credits|billing|ai\.studio/i);
        expect(failure.detail).toContain("prepayment credits");
        expect(failure.code).toBe("quota_exhausted");
    });

    it("passes a message already written for a Guardian through unchanged", () => {
        const failure = describeFailure(
            new GuardianFacingError("Blocked by a safety gate: crisis"),
        );
        expect(failure.reason).toBe("Blocked by a safety gate: crisis");
        expect(failure.code).toBe("refused");
    });
});
