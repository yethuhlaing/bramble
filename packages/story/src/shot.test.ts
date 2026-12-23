import { describe, expect, it } from "vitest";

import { fallbackArc, skeletonFromArc } from "./arc";
import { buildPagePlan, type EngineProfile } from "./engine";
import { defaultStorySettings, textWellInstruction } from "./settings";
import {
    MOTION_NOTE_MAX_LENGTH,
    motionNoteRejection,
    SHOT_WORD_CAP,
    shotLengthViolation,
    shotWordCount,
    stillPrompt,
} from "./shot";

/**
 * A Film's Shots (SM17, SM18), as pure rules: how short a Shot's words are,
 * what a Motion Note may say, and that a still keeps no Text Well.
 */

const sensitivities = {
    topicsToAvoid: [],
    wordsToAvoid: ["thunder"],
    knownTriggers: [],
};

const profile: EngineProfile = {
    name: "Ayla",
    pronouns: "she/her",
    ageBand: "5-7",
    readingLevel: "early_reader",
    familyStructure: "single_parent",
    worldDetails: {},
};

describe("a Shot's words", () => {
    it("fit at the cap and break one word past it", () => {
        const atCap = Array.from({ length: SHOT_WORD_CAP }, () => "word").join(
            " ",
        );
        expect(shotWordCount(atCap)).toBe(SHOT_WORD_CAP);
        expect(shotLengthViolation(atCap)).toBeNull();
        expect(shotLengthViolation(`${atCap} more`)).toMatch(
            `${SHOT_WORD_CAP + 1} words`,
        );
    });

    it("are counted as heard, whatever the spacing", () => {
        expect(shotWordCount("  Ayla   packs\nher bag. ")).toBe(4);
    });
});

describe("a Motion Note on the way in", () => {
    it("is accepted when it is one short, safe action", () => {
        expect(
            motionNoteRejection("Ayla zips her bag shut.", sensitivities),
        ).toBeNull();
    });

    it("is refused when it names something on the Child's list", () => {
        expect(
            motionNoteRejection("Thunder rolls as Ayla looks up.", sensitivities),
        ).toMatchObject({ reason: "sensitive", terms: ["thunder"] });
    });

    it("is refused over the cap, blank, or carrying a Crisis signal", () => {
        expect(
            motionNoteRejection(
                "a".repeat(MOTION_NOTE_MAX_LENGTH + 1),
                sensitivities,
            ),
        ).toEqual({ reason: "too-long" });
        expect(motionNoteRejection("   ", sensitivities)).toEqual({
            reason: "empty",
        });
        expect(
            motionNoteRejection("Ayla says she wants to kill herself.", sensitivities),
        ).toEqual({ reason: "crisis" });
    });
});

describe("a Film still", () => {
    it("is drawn edge to edge, with no Text Well kept for words", () => {
        const prompt = stillPrompt({
            shotNumber: 2,
            shotCount: 6,
            sceneNote: "Ayla at the kitchen table.",
            settings: defaultStorySettings(new Date("2026-06-01")),
            framing: "medium",
        });
        expect(prompt).not.toContain(textWellInstruction("bottom"));
        expect(prompt).not.toContain(textWellInstruction("top"));
        expect(prompt).toContain("Ayla at the kitchen table.");
    });
});

describe("a Film's page plan", () => {
    const skeleton = skeletonFromArc(fallbackArc("short"), "short");

    it("asks every Shot's writer for short words and a Motion Note, and keeps no Text Well", () => {
        const plan = buildPagePlan(skeleton, profile, {}, { medium: "film" });
        for (const planned of plan.pages) {
            expect(planned.prompt).toContain(`${SHOT_WORD_CAP} words or fewer`);
            expect(planned.prompt).toContain("motionNote");
            expect(planned.prompt).not.toContain("bottom third");
        }
    });

    it("plans a Book's pages exactly as before", () => {
        const book = buildPagePlan(skeleton, profile, {});
        const film = buildPagePlan(skeleton, profile, {}, { medium: "book" });
        expect(film).toEqual(book);
        expect(book.pages[0]!.prompt).not.toContain("motionNote");
    });
});
