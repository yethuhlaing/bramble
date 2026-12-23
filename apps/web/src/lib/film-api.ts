import type { AppRouter } from "@bramble/api/routers/index";
import type { TRPCClient } from "@trpc/client";
import { TRPCError } from "@trpc/server";

import type { createCaller } from "@/server/session";
import type { MadeFilm, ShelfItem } from "@/types/films";

/**
 * The web app's reads and writes of a made Film (ADR 0013): the `film` row
 * the render stores (FM6), its short-lived mp4 link and the whole shelf
 * (FM7), and "Try again" after a failure. One place, so the screens never
 * have to know which procedure answers.
 */

type Caller = Awaited<ReturnType<typeof createCaller>>;

/**
 * A made Film by its id, or null when there is no Film by that id under
 * this Child — `/films/<id>` is tried as a Story first and a Film second,
 * so "not a Film" is an answer, not an error.
 */
export async function getFilm(
    caller: Caller,
    input: { childId: string; filmId: string },
): Promise<MadeFilm | null> {
    try {
        return await caller.film.getFilm(input);
    } catch (error) {
        if (error instanceof TRPCError && error.code === "NOT_FOUND") {
            return null;
        }
        throw error;
    }
}

/** A short-lived URL to the mp4, for the player and the download button. */
export async function signedFilmUrl(
    caller: Caller,
    input: { childId: string; filmId: string },
): Promise<string> {
    return (await caller.film.signedUrl(input)).url;
}

/** Everything on one Child's shelf, Books and Films, oldest first. */
export async function listShelf(
    caller: Caller,
    childId: string,
): Promise<ShelfItem[]> {
    return caller.library.list({ childId });
}

/**
 * Try again after a failed Film: a new Film Story drawn from the frozen
 * Blueprint, under its own progress channel, charged the Storyboard part
 * as any Film is (the failed one's charge was given back). Asking twice
 * lands on the same new Story.
 */
export async function retryFilm(
    client: TRPCClient<AppRouter>,
    input: { childId: string; storyId: string },
): Promise<{ storyId: string }> {
    return client.film.retry.mutate(input);
}
