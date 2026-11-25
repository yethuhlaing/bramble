import { describe, expect, it } from "vitest";

import { applyLexicon, lexiconGuidance, lexiconSchema } from "./lexicon";

/**
 * E18.1 — the Lexicon is used verbatim. Pure, so every rule is asserted
 * without a model: whole words only, the sentence's capitalisation kept,
 * one pass so a family word is never itself rewritten.
 */
describe("lexicon", () => {
    it("rewrites whole words only, with the family word as written and a capital where the sentence has one", () => {
        const text = "The blanket was lost. dad looked. Scared, she hid.";
        expect(
            applyLexicon(text, [
                { canonical: "Dad", family: "Baba" },
                { canonical: "blanket", family: "Wubbie" },
                { canonical: "scared", family: "wobbly" },
            ]),
        ).toBe("The Wubbie was lost. Baba looked. Wobbly, she hid.");
    });

    it("leaves a word that only contains a term alone", () => {
        expect(
            applyLexicon("The daddy-long-legs scared nobody.", [
                { canonical: "dad", family: "Baba" },
                { canonical: "scared", family: "wobbly" },
            ]),
        ).toBe("The daddy-long-legs wobbly nobody.");
    });

    it("never rewrites a family word with a later term", () => {
        // "Baba" would become "Papa" on a second pass; one pass means it does not.
        expect(
            applyLexicon("Dad waved.", [
                { canonical: "Dad", family: "Baba" },
                { canonical: "Baba", family: "Papa" },
            ]),
        ).toBe("Baba waved.");
    });

    it("matches multi-word terms across whitespace, longest first", () => {
        expect(
            applyLexicon("Her big brother and her brother's dog.", [
                { canonical: "brother", family: "bro" },
                { canonical: "big brother", family: "Kuya" },
            ]),
        ).toBe("Her Kuya and her bro's dog.");
    });

    it("allows at most six terms and no duplicate canonical term", () => {
        const term = (n: number) => ({ canonical: `w${n}`, family: `f${n}` });
        expect(
            lexiconSchema.safeParse(
                Array.from({ length: 7 }, (_, n) => term(n)),
            ).success,
        ).toBe(false);
        expect(
            lexiconSchema.safeParse([
                { canonical: "Dad", family: "Baba" },
                { canonical: "dad", family: "Papa" },
            ]).success,
        ).toBe(false);
        expect(
            lexiconSchema.safeParse(
                Array.from({ length: 6 }, (_, n) => term(n)),
            ).success,
        ).toBe(true);
    });

    it("renders guidance for the model only when there is something to say", () => {
        expect(lexiconGuidance([])).toBeNull();
        expect(
            lexiconGuidance([{ canonical: "scared", family: "wobbly" }]),
        ).toContain('say "wobbly", never "scared"');
    });
});
