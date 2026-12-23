import { describe, expect, it } from "vitest";

import { filmMoment, filmStages } from "./film-stages";

/**
 * The generating scene's one piece of logic for a Film: which of the two
 * stages a Storyboard is drawn in — writing, then drawing (SM17) — read
 * from the progress event. The job's own account is the truth; this only
 * positions it.
 */

const lit = (stages: ReturnType<typeof filmStages>) =>
    stages.map(
        (stage) => `${stage.label}${stage.done ? "✓" : stage.now ? "*" : ""}`,
    );

describe("filmStages", () => {
    it("lights Writing before the plan has a shot count", () => {
        expect(lit(filmStages(undefined))).toEqual(["Writing*", "Drawing"]);
    });

    it("moves to Drawing once every shot is written", () => {
        expect(
            lit(
                filmStages({
                    pageCount: 3,
                    written: [1, 2, 3],
                    illustrated: [1],
                    cover: false,
                }),
            ),
        ).toEqual(["Writing✓", "Drawing*"]);
    });

    it("trusts the job's own stage over the counts", () => {
        expect(
            lit(
                filmStages({
                    pageCount: 2,
                    written: [1],
                    illustrated: [],
                    cover: false,
                    stage: "drawing",
                }),
            ),
        ).toEqual(["Writing✓", "Drawing*"]);
    });

    it("marks both stages done once every still and the cover are drawn", () => {
        expect(
            lit(
                filmStages({
                    pageCount: 2,
                    written: [1, 2],
                    illustrated: [1, 2],
                    cover: true,
                }),
            ),
        ).toEqual(["Writing✓", "Drawing✓"]);
    });
});

describe("filmMoment", () => {
    it("puts the job's messages in the product's voice", () => {
        expect(filmMoment("started", undefined)).toBe(
            "Sharpening the pencils.",
        );
        expect(filmMoment("running", "page 2 of 6")).toBe(
            "Writing shot 2 of 6.",
        );
        expect(filmMoment("running", "illustration 3 of 6")).toBe(
            "Drawing still 3 of 6.",
        );
        expect(filmMoment("running", "cover")).toBe("Drawing the cover.");
    });
});
