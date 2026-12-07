import { describe, expect, it } from "vitest";

import type { FilmChoices } from "@/types/films";

import {
    canMakeFilm,
    choose,
    confirmedAs,
    planRewritten,
    shownChoices,
    UNTOUCHED,
} from "./film-confirmation";

const RACHEL: FilmChoices = {
    settings: {
        format: "portrait",
        mood: "cosy",
        setting: "everyday",
        light: "dusk",
        season: "autumn",
    },
    voice: "21m00Tcm4TlvDq8ikWAM",
    ambience: true,
};

/**
 * The Film Blueprint's one rule (ADR 0013, spec: "film.generate refuses a
 * Blueprint whose settings have not been explicitly confirmed"): "Make
 * film" waits until `film.confirmSettings` has recorded exactly the choices
 * on screen.
 */
describe("canMakeFilm", () => {
    it("follows the thread's own confirmation while nothing has been touched", () => {
        expect(canMakeFilm(UNTOUCHED, { serverConfirmed: false })).toBe(false);
        expect(canMakeFilm(UNTOUCHED, { serverConfirmed: true })).toBe(true);
    });

    it("asks for confirmation again after any choice is changed", () => {
        const tapped = choose(UNTOUCHED, { ...RACHEL, ambience: false });
        expect(canMakeFilm(tapped, { serverConfirmed: true })).toBe(false);
    });

    it("lets the Film be made once the choices on screen are confirmed", () => {
        const quiet = { ...RACHEL, ambience: false };
        const kept = confirmedAs(choose(UNTOUCHED, quiet), quiet);
        expect(canMakeFilm(kept, { serverConfirmed: false })).toBe(true);
        expect(shownChoices(kept, RACHEL)).toEqual(quiet);
    });

    it("asks again when the plan is rewritten after confirming", () => {
        // `story.plan` writes the Brief back to the thread, settings and
        // all, and the thread's flag is never cleared: the choices must be
        // confirmed onto it again before anything is made.
        const kept = confirmedAs(UNTOUCHED, RACHEL);
        const rewritten = planRewritten(kept);
        expect(canMakeFilm(rewritten, { serverConfirmed: true })).toBe(false);
        expect(shownChoices(rewritten, null)).toEqual(RACHEL);
        expect(
            canMakeFilm(planRewritten(UNTOUCHED), { serverConfirmed: true }),
        ).toBe(false);
    });
});

describe("shownChoices", () => {
    it("shows the Blueprint's preselection until something is tapped", () => {
        expect(shownChoices(UNTOUCHED, null)).toBeNull();
        expect(shownChoices(UNTOUCHED, RACHEL)).toEqual(RACHEL);
    });
});
