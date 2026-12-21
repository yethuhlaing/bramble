import { describe, expect, it } from "vitest";

import {
    buildPagePlan,
    EngineError,
    renderPageText,
    type EngineProfile,
} from "./engine";
import type { Skeleton } from "./skeleton";
import { fallbackArc, skeletonFromArc } from "./arc";

/**
 * The rendering half of the engine is pure: the same Skeleton, Profile
 * Version and Intake must produce the same page plan every time. The model
 * fills slots; it never chooses Beats, so everything deterministic is
 * asserted here without any AI.
 */

const bands = (guidance: string, id = "v1") => ({
    "2-4": [{ id, guidance }],
    "5-7": [{ id, guidance }],
    "8-10": [{ id, guidance }],
});

const skeleton: Skeleton = {
    kind: "short",
    beats: [
        {
            id: "opening",
            requiredVariables: ["childName"],
            variants: bands(
                "{{childName}} wakes up feeling wobbly. {{slot:narration}}",
            ),
        },
        {
            id: "worry",
            requiredVariables: ["childName", "worry"],
            variants: bands(
                "{{childName}} names the worry: {{worry}}. {{slot:narration}}",
            ),
        },
        {
            id: "comfort",
            requiredVariables: ["childName"],
            variants: {
                "2-4": [
                    {
                        id: "with-pet",
                        guidance:
                            "{{childName}} hugs {{petName}} the {{petSpecies}}. {{slot:narration}}",
                    },
                    {
                        id: "alone",
                        guidance:
                            "{{childName}} takes a deep breath. {{slot:narration}}",
                    },
                ],
                "5-7": [
                    {
                        id: "with-pet",
                        guidance:
                            "{{childName}} hugs {{petName}} the {{petSpecies}}. {{slot:narration}}",
                    },
                    {
                        id: "alone",
                        guidance:
                            "{{childName}} takes a deep breath. {{slot:narration}}",
                    },
                ],
                "8-10": [
                    {
                        id: "with-pet",
                        guidance:
                            "{{childName}} hugs {{petName}} the {{petSpecies}}. {{slot:narration}}",
                    },
                    {
                        id: "alone",
                        guidance:
                            "{{childName}} takes a deep breath. {{slot:narration}}",
                    },
                ],
            },
        },
        {
            id: "try",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} tries once. {{slot:narration}}"),
        },
        {
            id: "succeed",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} manages it. {{slot:narration}}"),
        },
        {
            id: "close",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} sleeps soundly. {{slot:narration}}"),
        },
    ],
};

const profileWithDog: EngineProfile = {
    name: "Ayla",
    pronouns: "she/her",
    ageBand: "5-7",
    readingLevel: "early_reader",
    familyStructure: "two_parents",
    worldDetails: {
        pets: [{ name: "Biscuit", species: "dog" }],
    },
};

const profileWithoutPet: EngineProfile = {
    name: "Ayla",
    pronouns: "she/her",
    ageBand: "5-7",
    readingLevel: "early_reader",
    familyStructure: "two_parents",
    worldDetails: {},
};

const intake = { worry: "the first day at a new school" };

describe("buildPagePlan", () => {
    it("gives a deterministic page count per Age Band: same inputs, same count, one Page per Beat", () => {
        const first = buildPagePlan(skeleton, profileWithDog, intake);
        const second = buildPagePlan(skeleton, profileWithDog, intake);
        expect(first.pageCount).toBe(skeleton.beats.length);
        expect(second).toEqual(first);
        expect(first.pages.map((p) => p.pageNumber)).toEqual([
            1, 2, 3, 4, 5, 6,
        ]);
    });

    it("puts every variable a Beat declares into that Page's text, before the model fills anything", () => {
        const plan = buildPagePlan(skeleton, profileWithDog, intake);
        for (const page of plan.pages) {
            const beat = skeleton.beats.find((b) => b.id === page.beatId);
            const text = renderPageText(page, {
                narration: "Filled by the model.",
            });
            for (const variable of beat?.requiredVariables ?? []) {
                const value =
                    variable === "childName"
                        ? "Ayla"
                        : intake[variable as keyof typeof intake];
                expect(text).toContain(value);
            }
        }
    });

    it("leaves no dangling reference when an optional World Detail is missing", () => {
        const plan = buildPagePlan(skeleton, profileWithoutPet, intake);
        const comfort = plan.pages.find((p) => p.beatId === "comfort");
        expect(comfort?.variantId).toBe("alone");
        const text = renderPageText(comfort!, { narration: "Model text." });
        expect(text).not.toMatch(/\{\{|petName|petSpecies|undefined/);

        // With the pet declared, the richer Variant is chosen.
        const withPet = buildPagePlan(skeleton, profileWithDog, intake);
        const page = withPet.pages.find((p) => p.beatId === "comfort");
        expect(page?.variantId).toBe("with-pet");
        expect(renderPageText(page!, { narration: "Model text." })).toContain(
            "Biscuit",
        );
    });

    it("rejects a plan whose declared variables cannot be supplied", () => {
        expect(() => buildPagePlan(skeleton, profileWithDog, {})).toThrow(
            EngineError,
        );
    });

    /**
     * E17.5 revised — a confirmed Blueprint steers the page it describes.
     * This is what makes correcting the plan change the Book rather than a
     * caption about it.
     */
    describe("the Blueprint's steer", () => {
        it("reaches the prompt of the page it plans, and no other", () => {
            const plan = buildPagePlan(skeleton, profileWithDog, intake, {
                steers: { opening: "Maya wakes to the sound of the cot." },
            });
            const opening = plan.pages.find((p) => p.beatId === "opening");
            const worry = plan.pages.find((p) => p.beatId === "worry");
            expect(opening?.steer).toBe("Maya wakes to the sound of the cot.");
            expect(opening?.prompt).toContain(
                "Maya wakes to the sound of the cot.",
            );
            expect(worry?.steer).toBeUndefined();
            expect(worry?.prompt).not.toContain("cot");
        });

        it("never touches the fixed text a Beat's Variant owns", () => {
            const plain = buildPagePlan(skeleton, profileWithDog, intake);
            const steered = buildPagePlan(skeleton, profileWithDog, intake, {
                steers: { opening: "Maya wakes to the sound of the cot." },
            });
            expect(steered.pages.map((p) => p.template)).toEqual(
                plain.pages.map((p) => p.template),
            );
            expect(steered.pages.map((p) => p.slots)).toEqual(
                plain.pages.map((p) => p.slots),
            );
        });

        it("plans identically to before composition existed when there is none", () => {
            expect(buildPagePlan(skeleton, profileWithDog, intake, {})).toEqual(
                buildPagePlan(skeleton, profileWithDog, intake),
            );
        });
    });
});

describe("buildPagePlan — the Takeaway (SM4)", () => {
    const hero = {
        name: "Ayla",
        pronouns: "she/her",
        ageBand: "5-7" as const,
        readingLevel: "early_reader" as const,
        familyStructure: "single_parent",
        worldDetails: {},
    };
    const arc = fallbackArc("short", "challenge");
    const plan = (takeaway?: string | null) =>
        buildPagePlan(
            skeletonFromArc(arc, "short"),
            hero,
            {},
            {
                steers: Object.fromEntries(arc.map((b) => [b.id, b.line])),
                takeaway,
            },
        );

    it("gives the Takeaway to the last Page's writer and no other", () => {
        const { pages } = plan("I can try again.");
        expect(pages.at(-1)!.takeaway).toBe("I can try again.");
        expect(pages.at(-1)!.prompt).toContain("I can try again.");
        for (const page of pages.slice(0, -1)) {
            expect(page.takeaway).toBeUndefined();
            expect(page.prompt).not.toContain("I can try again.");
        }
    });

    it("plans every Page exactly as before when there is no Takeaway", () => {
        expect(plan(null)).toEqual(plan());
        expect(plan("  ")).toEqual(plan());
        expect(plan().pages.every((page) => !("takeaway" in page))).toBe(true);
    });
});
