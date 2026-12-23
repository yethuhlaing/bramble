import { TRPCError } from "@trpc/server";

import { getFilm, signedFilmUrl } from "@/lib/film-api";
import { createCaller, requireSession } from "@/server/session";
import type { FilmStoryView, MadeFilm, StoryboardView } from "@/types/films";

/**
 * Reading one Film for its own page (ADR 0013).
 *
 * `/films/<id>` is reached two ways: from the flow, which knows the Story
 * that is being made, and from the shelf or an email, which know the Film
 * that was made. The id is tried as a Story first (`film.get`, which also
 * says whether it is still generating or stopped) and as a Film second.
 */
export type FilmPage =
    | { kind: "story"; story: FilmStoryView; film: null }
    | {
          kind: "film";
          story: FilmStoryView | null;
          film: MadeFilm;
          url: string | null;
      }
    | { kind: "missing" };

export async function loadFilmPage(
    childId: string,
    id: string,
): Promise<FilmPage> {
    const session = await requireSession();
    const caller = await createCaller(session);

    let story: FilmStoryView | null = null;
    try {
        story = await caller.film.get({ childId, storyId: id });
    } catch (error) {
        if (!(error instanceof TRPCError && error.code === "NOT_FOUND")) {
            throw error;
        }
    }

    const filmId = story?.filmId ?? (story ? null : id);
    const film = filmId ? await getFilm(caller, { childId, filmId }) : null;
    if (film) {
        const url = await signedFilmUrl(caller, { childId, filmId: film.id });
        return { kind: "film", story, film, url };
    }
    if (story) return { kind: "story", story, film: null };
    return { kind: "missing" };
}

/** The thread a draft Film Story was forked from, if any. */
export async function conversationOfFilmStory(
    childId: string,
    storyId: string,
): Promise<string | null> {
    const session = await requireSession();
    const caller = await createCaller(session);
    const threads = await caller.story.conversations({ childId, form: "film" });
    return threads.find((thread) => thread.storyId === storyId)?.id ?? null;
}

/** A Film's Storyboard, for its first paint (SM18). */
export async function loadStoryboard(
    childId: string,
    storyId: string,
): Promise<StoryboardView> {
    const session = await requireSession();
    const caller = await createCaller(session);
    return caller.film.storyboard({ childId, storyId });
}
