import { describe, expect, it } from "vitest";

import {
    acceptBrief,
    acceptNotes,
    briefIsUsable,
    briefLines,
    BRIEF_MAX_NOTES,
    BRIEF_VALUE_MAX_LENGTH,
} from "./brief";

describe("acceptNotes", () => {
    it("keeps what the agent learned, trimmed", () => {
        expect(
            acceptNotes([
                { label: "  When  ", value: " Saturday mornings " },
                { label: "Who", value: "Coach Pete" },
            ]),
        ).toEqual([
            { label: "When", value: "Saturday mornings" },
            { label: "Who", value: "Coach Pete" },
        ]);
    });

    it("lets a later turn correct a note rather than contradict it", () => {
        // A conversation revises itself: "actually it's next week" has to
        // change the note, not add a second one that disagrees with it.
        expect(
            acceptNotes([
                { label: "When", value: "This Saturday" },
                { label: "when", value: "Next Saturday" },
            ]),
        ).toEqual([{ label: "when", value: "Next Saturday" }]);
    });

    it("drops a half-written note rather than storing an empty fact", () => {
        expect(
            acceptNotes([
                { label: "When", value: "   " },
                { label: "", value: "Saturdays" },
                { label: "Who", value: 7 },
                { value: "no label at all" },
            ]),
        ).toEqual([]);
    });

    it("bounds the list and each value", () => {
        const many = Array.from({ length: BRIEF_MAX_NOTES + 4 }, (_, i) => ({
            label: `Note ${i}`,
            value: "x",
        }));
        expect(acceptNotes(many)).toHaveLength(BRIEF_MAX_NOTES);

        const long = acceptNotes([{ label: "When", value: "x".repeat(1000) }]);
        expect(long[0]?.value).toHaveLength(BRIEF_VALUE_MAX_LENGTH);
    });

    it("is nothing when there is nothing", () => {
        expect(acceptNotes(undefined)).toEqual([]);
        expect(acceptNotes([])).toEqual([]);
    });
});

describe("acceptBrief", () => {
    it("takes the agent's summary when it wrote one", () => {
        expect(
            acceptBrief({
                summary: "Maya dreads swimming.",
                notes: [{ label: "When", value: "Saturdays" }],
                fallbackSummary: "she hates swimming lessons",
            }),
        ).toEqual({
            summary: "Maya dreads swimming.",
            notes: [{ label: "When", value: "Saturdays" }],
        });
    });

    it("falls back to the Situation, so a Brief always has a summary", () => {
        for (const summary of [undefined, null, "", "   "]) {
            expect(
                acceptBrief({ summary, fallbackSummary: "she hates swimming" })
                    .summary,
            ).toBe("she hates swimming");
        }
    });
});

describe("briefIsUsable", () => {
    it("asks almost nothing: a thin Brief makes a thinner book, not no book", () => {
        expect(briefIsUsable({ summary: "swimming", notes: [] })).toBe(true);
        expect(briefIsUsable({ summary: "  ", notes: [] })).toBe(false);
    });
});

describe("briefLines", () => {
    it("reads as what a parent said, for the composing prompt", () => {
        const lines = briefLines({
            summary: "Maya dreads swimming.",
            notes: [{ label: "When", value: "Saturdays" }],
        }).join("\n");
        expect(lines).toContain("Maya dreads swimming.");
        expect(lines).toContain("- When: Saturdays");
    });

    it("says only the summary when nothing else was learned", () => {
        expect(
            briefLines({ summary: "Maya dreads swimming.", notes: [] }),
        ).toEqual(["What this story is about: Maya dreads swimming."]);
    });
});
