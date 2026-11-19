import { describe, expect, it } from "vitest";

import { DATA_PROMISES } from "./copy";

/**
 * S15 — the data promises are product copy, not fine print. W7 renders them;
 * this pins that the claims exist and say what the ADRs guarantee.
 */
describe("data promises copy", () => {
    it("states the no-training guarantee and the no-photo rule", () => {
        expect(DATA_PROMISES.noTraining).toMatch(/never used to train/i);
        expect(DATA_PROMISES.noPhotos).toMatch(/no photo/i);
        expect(DATA_PROMISES.oneClickDelete).toMatch(/delete/i);
    });
});
