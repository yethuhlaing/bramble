import { describe, expect, it } from "vitest";

import type { JobsConfig } from "./config";
import { serveGuard } from "./serve";

const base: JobsConfig = {
    INNGEST_EVENT_KEY: "event-key",
    INNGEST_SIGNING_KEY: "signkey-prod-abc",
    INNGEST_CONCURRENCY_LIMIT: 4,
    AI_TEXT_CONCURRENCY: 2,
    AI_IMAGE_CONCURRENCY: 2,
    INNGEST_ALLOW_UNSIGNED: false,
};

describe("job endpoint signature verification", () => {
    it("is mandatory outside local development", () => {
        // An unsigned job endpoint lets anyone run our functions, at our expense,
        // against our database. This must fail at boot, not at the first request.
        expect(() => serveGuard({ ...base, INNGEST_SIGNING_KEY: "" })).toThrow(
            /INNGEST_SIGNING_KEY is required/,
        );
    });

    it("passes the signing key through when it is present", () => {
        expect(serveGuard(base)).toEqual({ signingKey: "signkey-prod-abc" });
    });

    it("is waived only when the application explicitly allows unsigned", () => {
        expect(
            serveGuard({
                ...base,
                INNGEST_SIGNING_KEY: "",
                INNGEST_ALLOW_UNSIGNED: true,
            }),
        ).toEqual({ signingKey: undefined });
    });
});
