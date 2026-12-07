import type { AppRouter } from "@bramble/api/routers/index";
import type { inferProcedureOutput } from "@trpc/server";

import type { FilmFormat } from "@/components/films/format";
import type { ShelfBook } from "@/server/library";

/**
 * The shapes the Film flow renders (ADR 0013), beside the Book's in
 * `./stories.ts`. Typed as the `film` router's own outputs where the
 * procedure exists; the rest is the surface FM6/FM7 will add, declared once
 * here and reached only through `@/lib/film-api`.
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

/** A made Film as the player and the shelf see it (`film.getFilm`, FM7). */
export type MadeFilm = {
    id: string;
    title: string | null;
    format: FilmFormat;
    durationSeconds: number;
    watermark: boolean;
    createdAt: Date | string;
};

/** One thing standing on the shelf: a Book or a Film (`library.list`, FM7). */
export type ShelfItem =
    | ({ kind: "book" } & ShelfBook)
    | ({ kind: "film"; url: string | null } & MadeFilm);
