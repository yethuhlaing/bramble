import { describe, expect, it } from "vitest";

import { filmMoment, filmStages } from "./film-stages";

/**
 * The generating scene's one piece of logic for a Film: which of the four
 * stages — writing, drawing, narrating, filming — the job is in, read from
 * the progress event. The job's own account is the truth; this only
 * positions it. The expected values are the spec's (FM5/FM6: stages
 * `writing`, `drawing`, `narrating`, `filming`, under the Story id).
 */

const lit = (stages: ReturnType<typeof filmStages>) =>
    stages.map(
        (stage) => `${stage.label}${stage.done ? "✓" : stage.now ? "*" : ""}`,
    );

describe("filmStages", () => {
    it("lights Writing before the plan has a page count", () => {
        expect(lit(filmStages(undefined))).toEqual([
            "Writing*",
            "Drawing",
            "Narrating",
            "Filming",
        ]);
    });

    it("moves to Drawing once every page is written", () => {
        expect(
            lit(
                filmStages({
                    pageCount: 3,
                    written: [1, 2, 3],
                    illustrated: [1],
                    cover: false,
                }),
            ),
        ).toEqual(["Writing✓", "Drawing*", "Narrating", "Filming"]);
    });

    it("moves to Narrating once the pages and the cover are drawn", () => {
        expect(
            lit(
                filmStages({
                    pageCount: 2,
                    written: [1, 2],
                    illustrated: [1, 2],
                    cover: true,
                }),
            ),
        ).toEqual(["Writing✓", "Drawing✓", "Narrating*", "Filming"]);
    });

    it("moves to Filming once every page is narrated", () => {
        expect(
            lit(
                filmStages({
                    pageCount: 2,
                    written: [1, 2],
                    illustrated: [1, 2],
                    cover: true,
                    narrated: [1, 2],
                }),
            ),
        ).toEqual(["Writing✓", "Drawing✓", "Narrating✓", "Filming*"]);
    });

    it("trusts the job's own stage over the counts", () => {
        expect(
            lit(
                filmStages({
                    pageCount: 2,
                    written: [1, 2],
                    illustrated: [],
                    cover: false,
                    stage: "filming",
                }),
            ),
        ).toEqual(["Writing✓", "Drawing✓", "Narrating✓", "Filming*"]);
    });

    it("marks every stage done when the film is made", () => {
        expect(
            lit(
                filmStages({
                    pageCount: 2,
                    written: [1, 2],
                    illustrated: [1, 2],
                    cover: true,
                    narrated: [1, 2],
                    filmed: true,
                }),
            ),
        ).toEqual(["Writing✓", "Drawing✓", "Narrating✓", "Filming✓"]);
    });
});

describe("filmMoment", () => {
    it("puts the job's messages in the product's voice", () => {
        expect(filmMoment("started", undefined)).toBe(
            "Sharpening the pencils.",
        );
        expect(filmMoment("running", "page 2 of 6")).toBe(
            "Writing page 2 of 6.",
        );
        expect(filmMoment("running", "illustration 3 of 6")).toBe(
            "Drawing picture 3 of 6.",
        );
        expect(filmMoment("running", "narration 4 of 6")).toBe(
            "Reading page 4 of 6 aloud.",
        );
        expect(filmMoment("running", "clip 1 of 6")).toBe(
            "Filming page 1 of 6.",
        );
        expect(filmMoment("running", "assemble")).toBe(
            "Putting the pages together.",
        );
    });
});
