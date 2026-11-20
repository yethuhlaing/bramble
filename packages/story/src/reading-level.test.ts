import { describe, expect, it } from "vitest";

import type { IntakeAnswers } from "./intake";
import { buildPagePlan, type EngineProfile } from "./engine";
import { checkReadingLevel } from "./reading-level";
import type { Skeleton } from "./skeleton";

/**
 * S5: Reading Level is measured on output and independent of Age Band
 * (ADR 0003). One test per acceptance criterion.
 */

const profile = (overrides: Partial<EngineProfile> = {}): EngineProfile => ({
    name: "Ayla",
    pronouns: "she/her",
    ageBand: "5-7",
    readingLevel: "early_reader",
    familyStructure: "single_parent",
    worldDetails: {},
    ...overrides,
});

/** Guidance differs per Age Band so the age axis is observable. */
const SKELETON: Skeleton = {
    kind: "full",
    beats: [
        {
            id: "opening",
            requiredVariables: ["childName"],
            variants: {
                "2-4": [
                    {
                        id: "v24",
                        guidance:
                            "{{childName}} toddles in. {{slot:narration}}",
                    },
                ],
                "5-7": [
                    {
                        id: "v57",
                        guidance: "{{childName}} walks in. {{slot:narration}}",
                    },
                ],
                "8-10": [
                    {
                        id: "v810",
                        guidance:
                            "{{childName}} strides in. {{slot:narration}}",
                    },
                ],
            },
        },
    ],
};

const intake: IntakeAnswers = {};

describe("reading level (S5)", () => {
    it("varies independently of Age Band: each axis changes only its own part of the plan", () => {
        const base = buildPagePlan(SKELETON, profile(), intake);

        // Vary Reading Level only: same Variant and template, different
        // reading-level instruction in the prompt.
        const harder = buildPagePlan(
            SKELETON,
            profile({ readingLevel: "independent_reader" }),
            intake,
        );
        expect(harder.pages[0]?.variantId).toBe(base.pages[0]?.variantId);
        expect(harder.pages[0]?.template).toBe(base.pages[0]?.template);
        expect(harder.pages[0]?.prompt).not.toBe(base.pages[0]?.prompt);

        // Vary Age Band only: different Variant, identical reading-level
        // instruction. The level never collapses back into age.
        const older = buildPagePlan(
            SKELETON,
            profile({ ageBand: "8-10" }),
            intake,
        );
        expect(older.pages[0]?.variantId).toBe("v810");
        expect(base.pages[0]?.variantId).toBe("v57");
        const readingSection = (prompt: string) =>
            prompt.slice(prompt.indexOf("Reading level:"));
        expect(readingSection(older.pages[0]?.prompt ?? "")).toBe(
            readingSection(base.pages[0]?.prompt ?? ""),
        );
    });

    it("measures generated text against the level's rules instead of assuming compliance", () => {
        // Compliant for pre_reader: short sentences, short words.
        expect(
            checkReadingLevel("Ayla wakes up. She smiles.", "pre_reader").ok,
        ).toBe(true);

        // Too hard for pre_reader: a sentence over the word cap...
        const longSentence =
            "Ayla wakes up early and wonders what the brand new school will bring today.";
        const tooLong = checkReadingLevel(longSentence, "pre_reader");
        expect(tooLong.ok).toBe(false);
        if (!tooLong.ok) {
            expect(tooLong.violations.join(" ")).toMatch(/words/);
        }

        // ...and a word over the syllable cap.
        const tooComplex = checkReadingLevel(
            "Ayla felt extraordinary.",
            "pre_reader",
        );
        expect(tooComplex.ok).toBe(false);

        // Too babyish for independent_reader: average sentence length
        // below the level's floor. The same text is fine for pre_reader.
        const babyish = "Ayla runs. She hops. Fun!";
        expect(checkReadingLevel(babyish, "independent_reader").ok).toBe(false);
        expect(checkReadingLevel(babyish, "pre_reader").ok).toBe(true);

        // The long sentence that failed pre_reader is fine for
        // independent_reader: the rules really are per level.
        expect(checkReadingLevel(longSentence, "independent_reader").ok).toBe(
            true,
        );
    });

    it("does not count the silent endings English spells but does not say", () => {
        // "favourite" has four vowel groups and three spoken syllables.
        // Counting groups alone rejects a page an early reader reads fine.
        expect(
            checkReadingLevel("Hlaing held a favourite pillow.", "early_reader")
                .ok,
        ).toBe(true);

        // Silent "e" and silent "-ed", at the strictest level.
        expect(checkReadingLevel("She arrived home.", "pre_reader").ok).toBe(
            true,
        );

        // A spoken "-ed" after t or d still counts.
        expect(checkReadingLevel("She wanted it.", "pre_reader").ok).toBe(true);
        expect(checkReadingLevel("Ayla celebrated it.", "pre_reader").ok).toBe(
            false,
        );

        // The correction is not a licence: a genuinely long word still fails.
        expect(
            checkReadingLevel("The caterpillar wandered.", "early_reader").ok,
        ).toBe(false);
    });
});
