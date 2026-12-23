import type { AppRouter } from "@bramble/api/routers/index";
import type { inferProcedureOutput } from "@trpc/server";

/**
 * The shapes the Film flow renders (ADR 0013), beside the Book's in
 * `./stories.ts`. Every one is a router's own output, so a change to a
 * procedure breaks the screens at compile time rather than at runtime.
 */

type FilmBlueprintOutput = inferProcedureOutput<AppRouter["film"]["blueprint"]>;
type FilmGetOutput = inferProcedureOutput<AppRouter["film"]["get"]>;

/** The Blueprint as the Film screen renders it: the Book's plus Voice and Ambience. */
export type FilmBlueprintView = FilmBlueprintOutput["blueprint"];

/** One reader on offer, from the committed list. */
export type VoiceOption = FilmBlueprintOutput["voices"][number];

/** Where a Film Story is: `film.get`. */
export type FilmStoryView = FilmGetOutput;

/** The two Film choices, with the five Story Settings they sit beside. */
export type FilmChoices = {
    settings: FilmBlueprintView["settings"];
    voice: string;
    ambience: boolean;
};

/** A Film's Storyboard: its Shots, redraws left, and Animate's price (SM18). */
export type StoryboardView = inferProcedureOutput<
    AppRouter["film"]["storyboard"]
>;

/** A made Film as the player and the shelf see it (`film.getFilm`, FM7). */
export type MadeFilm = inferProcedureOutput<AppRouter["film"]["getFilm"]>;

/** One thing standing on the shelf: a Book or a Film (`library.list`, FM7). */
export type ShelfItem = inferProcedureOutput<
    AppRouter["library"]["list"]
>[number];
