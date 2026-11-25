import { describe, expect, it } from "vitest";

import {
    MAPPING_CONFIDENCE_THRESHOLD,
    resolveMapping,
    situationSchema,
} from "./mapping";

/**
 * E17.2 — Mapping is decided here, pure. The model ranks; this module picks,
 * applies the product threshold, and refuses anything not in the catalogue.
 */
const catalogue = [
    { id: "s-noise", slug: "loud-noises", title: "Sudden loud noises" },
    { id: "s-dark", slug: "the-dark", title: "The dark" },
    { id: "s-dentist", slug: "the-dentist", title: "The dentist" },
];

describe("mapping", () => {
    it("is confident when the best candidate clears the threshold", () => {
        const resolved = resolveMapping(
            {
                candidates: [
                    { slug: "loud-noises", confidence: 0.9 },
                    { slug: "the-dark", confidence: 0.2 },
                ],
            },
            catalogue,
        );
        expect(resolved).toMatchObject({
            confident: true,
            best: { id: "s-noise", slug: "loud-noises", confidence: 0.9 },
        });
        expect(resolved?.alternatives.map((s) => s.slug)).toEqual(["the-dark"]);
    });

    it("offers the nearest two and is not confident below the threshold", () => {
        const resolved = resolveMapping(
            {
                candidates: [
                    { slug: "the-dark", confidence: 0.3 },
                    { slug: "the-dentist", confidence: 0.35 },
                    { slug: "loud-noises", confidence: 0.1 },
                ],
            },
            catalogue,
        );
        expect(resolved?.confident).toBe(false);
        // Ranked by confidence, not by the order the model returned.
        expect(resolved?.best.slug).toBe("the-dentist");
        expect(resolved?.alternatives.map((s) => s.slug)).toEqual([
            "the-dark",
            "loud-noises",
        ]);
    });

    it("never chooses a Scenario that is not in the catalogue", () => {
        const resolved = resolveMapping(
            {
                candidates: [
                    { slug: "invented-scenario", confidence: 0.99 },
                    { slug: "the-dark", confidence: 0.7 },
                ],
            },
            catalogue,
        );
        expect(resolved?.best.slug).toBe("the-dark");
        expect(
            resolveMapping(
                { candidates: [{ slug: "nothing-real", confidence: 1 }] },
                catalogue,
            ),
        ).toBeNull();
    });

    it("treats the threshold as a product constant, overridable per call", () => {
        const verdict = { candidates: [{ slug: "the-dark", confidence: 0.5 }] };
        expect(resolveMapping(verdict, catalogue)?.confident).toBe(
            0.5 >= MAPPING_CONFIDENCE_THRESHOLD,
        );
        expect(resolveMapping(verdict, catalogue, 0.4)?.confident).toBe(true);
    });

    it("bounds what a Guardian may type into the Composer", () => {
        expect(situationSchema.safeParse("  hi ").success).toBe(false);
        expect(situationSchema.safeParse("x".repeat(601)).success).toBe(false);
        expect(
            situationSchema.safeParse("  scared of the hand dryer  ").data,
        ).toBe("scared of the hand dryer");
    });
});
