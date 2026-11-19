import { describe, expect, it } from "vitest";

import {
    type ProfileDraft,
    canLeaveStep,
    emptyDraft,
    firstUnansweredStep,
    toProfileInput,
} from "./draft";

/**
 * The builder's one piece of real logic: turning a half-made character into
 * something S1's `child.create` will accept — or refusing to.
 *
 * ADR 0001 is what these tests are actually guarding: no code path may invent
 * a Family Structure for a Child whose Guardian has not chosen one.
 */

function answered(overrides: Partial<ProfileDraft> = {}): ProfileDraft {
    return {
        ...emptyDraft(),
        name: "  Rosa  ",
        ageBand: "5-7",
        pronouns: "she/her",
        familyStructure: "blended",
        readingLevel: "early_reader",
        ...overrides,
    };
}

describe("profile draft", () => {
    it("never defaults a Family Structure", () => {
        const draft = emptyDraft();
        expect(draft.familyStructure).toBeNull();

        const withoutFamily = answered({ familyStructure: null });
        expect(canLeaveStep("family", withoutFamily)).toBe(false);
        expect(firstUnansweredStep(withoutFamily)).toBe("family");
        expect(toProfileInput(withoutFamily)).toBeNull();
    });

    it("refuses to build an input while any question is unanswered", () => {
        expect(toProfileInput(emptyDraft())).toBeNull();
        expect(toProfileInput(answered({ name: "   " }))).toBeNull();
        expect(toProfileInput(answered({ ageBand: null }))).toBeNull();
        expect(toProfileInput(answered({ readingLevel: null }))).toBeNull();
    });

    it("builds the profile once every question has an answer", () => {
        const input = toProfileInput(
            answered({
                namePronunciation: " ROH-zah ",
                comfortObject: "a soft blanket",
                pets: [{ species: "dog", name: " Biscuit " }],
                sensitivities: {
                    topicsToAvoid: ["hospitals"],
                    wordsToAvoid: [],
                    knownTriggers: [],
                },
            }),
        );

        expect(input).not.toBeNull();
        expect(input?.name).toBe("Rosa");
        expect(input?.namePronunciation).toBe("ROH-zah");
        expect(input?.familyStructure).toBe("blended");
        expect(input?.worldDetails).toEqual({
            pets: [{ species: "dog", name: "Biscuit" }],
            comfortObject: "a soft blanket",
        });
        expect(input?.sensitivities?.topicsToAvoid).toEqual(["hospitals"]);
    });

    it("keeps a picked pet from vanishing at save time", () => {
        const draft = answered({ pets: [{ species: "cat", name: "" }] });
        expect(canLeaveStep("world", draft)).toBe(false);
        expect(toProfileInput(draft)).toBeNull();
    });
});
