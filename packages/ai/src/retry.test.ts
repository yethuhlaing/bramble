import { describe, expect, it } from "vitest";

import { classify } from "./retry";

/**
 * A provider error as `@fal-ai/client` throws it: the reason lives in
 * `body.detail`, while `message` has already collapsed to the status text.
 */
function falError(status: number, detail: string): Error {
    const error = new Error(status === 422 ? "Unprocessable Entity" : "Forbidden");
    Object.assign(error, { name: "ApiError", status, body: { detail } });
    return error;
}

describe("classify", () => {
    it("keeps the provider's own sentence instead of the bare status text", () => {
        const error = classify(falError(403, "Exhausted balance. Top up to continue."));

        expect(error.message).toContain("Exhausted balance");
        expect(error.status).toBe(403);
    });

    it("reads an exhausted balance as billing, not as a bad key", () => {
        const error = classify(falError(403, "Exhausted balance. Top up to continue."));

        expect(error.kind).toBe("quota_exhausted");
        expect(error.retryable).toBe(false);
    });

    it("still reads a rejected key as auth", () => {
        const error = classify(falError(401, "invalid key credentials"));

        expect(error.kind).toBe("auth");
        expect(error.message).toContain("invalid key credentials");
    });

    it("joins a validation body's field messages", () => {
        const error = new Error("Unprocessable Entity");
        Object.assign(error, {
            status: 422,
            body: { detail: [{ loc: ["body", "prompt"], msg: "field required" }] },
        });

        expect(classify(error).message).toContain("field required");
    });

    it("falls back to the thrown message when there is no body", () => {
        expect(classify(new Error("socket hang up")).message).toBe("socket hang up");
    });
});
