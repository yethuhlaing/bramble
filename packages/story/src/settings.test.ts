import { describe, expect, it } from "vitest";

import { acceptEditActions, applyArcEdit } from "./edit";
import { buildPagePlan } from "./engine";
import { skeletonFromArc } from "./arc";
import {
    coverPrompt,
    defaultStorySettings,
    framingFor,
    illustrationPrompt,
    ILLUSTRATOR_SYSTEM,
    influenceLines,
    resolveStorySettings,
    seasonFor,
    STORY_SETTING_AXES,
    TEXT_WELL_FRACTION,
} from "./settings";

/**
 * ADR 0012: Story Settings vary the telling, the House Style owns the
 * drawing, and the illustrator is never shown the page's words.
 */
describe("Story Settings and Influences", () => {
    it("every axis has a default and an unknown value falls back to it", () => {
        const resolved = resolveStorySettings({
            mood: "silly",
            light: "not-a-light",
        } as never);
        expect(resolved.mood).toBe("silly");
        expect(resolved.light).toBe("daylight");
        for (const axis of STORY_SETTING_AXES) {
            expect(resolved[axis]).toBeTruthy();
        }
    });

    it("the season defaults from the date", () => {
        expect(seasonFor(new Date("2026-01-15"))).toBe("winter");
        expect(seasonFor(new Date("2026-04-15"))).toBe("spring");
        expect(seasonFor(new Date("2026-07-15"))).toBe("summer");
        expect(seasonFor(new Date("2026-10-15"))).toBe("autumn");
        expect(defaultStorySettings(new Date("2026-10-15")).season).toBe(
            "autumn",
        );
    });

    it("each value contributes one Influence per role, in axis order, empties left out", () => {
        const settings = resolveStorySettings({
            format: "landscape",
            mood: "brave",
            setting: "nature",
            light: "dusk",
            season: "winter",
        });
        const art = influenceLines(settings, "illustrator");
        expect(art).toHaveLength(5);
        expect(art[0]).toContain("landscape");
        expect(art[1]).toContain("brave");
        expect(art[4]).toContain("winter");
        const prose = influenceLines(settings, "writer");
        // Format, light and season say nothing to prose.
        expect(prose).toHaveLength(2);
        expect(prose[0]).toContain("brave");
        expect(prose[1]).toContain("nature");
    });

    it("the illustrator prompt forbids lettering, reserves the Text Well, and never carries the page's words", () => {
        const prompt = illustrationPrompt({
            pageNumber: 3,
            pageCount: 6,
            sceneNote: "Ayla at the gate, her dad behind her.",
            settings: defaultStorySettings(),
            framing: framingFor(3),
        });
        expect(prompt).toContain("no letters");
        expect(prompt).toContain(
            `bottom ${Math.round(TEXT_WELL_FRACTION * 100)}%`,
        );
        expect(prompt).toContain("Ayla at the gate");
        expect(prompt.startsWith(ILLUSTRATOR_SYSTEM)).toBe(true);
        const cover = coverPrompt({
            sceneNote: "Ayla at the window.",
            settings: defaultStorySettings(),
        });
        expect(cover).toContain("TOP");
        expect(cover).not.toContain("title lettered");
    });

    it("no two adjacent pages share a framing", () => {
        for (let n = 1; n < 12; n += 1) {
            expect(framingFor(n)).not.toBe(framingFor(n + 1));
        }
    });

    it("the writer's prompt carries the prose Influences and asks for a Scene Note", () => {
        const arc = [
            { id: "a", label: "A", line: "Ayla wakes." },
            { id: "b", label: "B", line: "Ayla worries." },
        ];
        const plan = buildPagePlan(
            skeletonFromArc(arc, "short"),
            {
                name: "Ayla",
                pronouns: "she/her",
                ageBand: "5-7",
                readingLevel: "early_reader",
                familyStructure: "single_parent",
                worldDetails: {},
            },
            {},
            {
                steers: { a: "Ayla wakes.", b: "Ayla worries." },
                settings: resolveStorySettings({ mood: "silly" }),
            },
        );
        expect(plan.pages[0]?.prompt).toContain("register is silly");
        expect(plan.pages[0]?.prompt).toContain("sceneNote");
        expect(plan.pages[0]?.framing).not.toBe(plan.pages[1]?.framing);
    });
});

describe("editing actions", () => {
    it("holds the kind's ceiling and the one-page floor, in action order", () => {
        const { accepted, refused } = acceptEditActions(
            [
                { kind: "remove_page", pageNumber: 6 },
                {
                    kind: "insert_page",
                    afterPageNumber: 2,
                    label: "X",
                    line: "x",
                },
                {
                    kind: "insert_page",
                    afterPageNumber: 2,
                    label: "Y",
                    line: "y",
                },
                { kind: "rewrite_page", pageNumber: 9, instruction: "no" },
            ],
            { kind: "short", pageCount: 6 },
        );
        expect(accepted.map((a) => a.kind)).toEqual([
            "remove_page",
            "insert_page",
        ]);
        expect(refused).toHaveLength(2);
    });

    it("inserting and removing renumber positionally and keep ids unique", () => {
        const arc = [
            { beatId: "open", label: "Open", line: "1" },
            { beatId: "mid", label: "Mid", line: "2" },
            { beatId: "end", label: "End", line: "3" },
        ];
        const inserted = applyArcEdit(arc, {
            kind: "insert_page",
            afterPageNumber: 1,
            label: "Open",
            line: "new",
        });
        expect(inserted.arc.map((a) => a.beatId)).toEqual([
            "open",
            "open-2",
            "mid",
            "end",
        ]);
        expect(inserted.insertedAt).toBe(2);
        expect([...inserted.moved.entries()]).toEqual([
            [1, 1],
            [2, 3],
            [3, 4],
        ]);
        const removed = applyArcEdit(arc, {
            kind: "remove_page",
            pageNumber: 2,
        });
        expect(removed.arc.map((a) => a.beatId)).toEqual(["open", "end"]);
        expect([...removed.moved.entries()]).toEqual([
            [1, 1],
            [3, 2],
        ]);
    });
});
