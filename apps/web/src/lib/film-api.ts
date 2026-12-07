import type { AppRouter } from "@bramble/api/routers/index";
import type { TRPCClient } from "@trpc/client";

import type { ShelfBook } from "@/server/library";
import type { createCaller } from "@/server/session";
import type { MadeFilm, ShelfItem } from "@/types/films";

/**
 * The one place the web app reaches Film procedures that are not merged
 * yet. FM6 adds `film.retry` and the `film` row; FM7 adds `film.getFilm`,
 * `film.signedUrl` and `library.list` with Film entries. Every stand-in is
 * marked TODO(FM7), the ticket that completes the surface. Until then each
 * call here looks the procedure up loosely and answers "not yet" when it is
 * absent, so the screens compile and render honestly against the branch
 * they are on.
 *
 * TODO(FM7): once those procedures exist, replace each `pending*` lookup
 * with the typed call and delete the loose types. Nothing outside this file
 * should need to change.
 */

type Caller = Awaited<ReturnType<typeof createCaller>>;

type PendingFilmReads = {
    getFilm?: (input: { childId: string; filmId: string }) => Promise<MadeFilm>;
    signedUrl?: (input: {
        childId: string;
        filmId: string;
    }) => Promise<{ url: string; expiresAt: Date | string }>;
};

type PendingLibraryReads = {
    list?: (input: { childId: string }) => Promise<ShelfItem[]>;
};

type PendingFilmWrites = {
    retry?: {
        mutate: (input: {
            childId: string;
            storyId: string;
        }) => Promise<{ storyId: string; conversationId: string }>;
    };
};

function pendingFilm(caller: Caller): PendingFilmReads {
    // TODO(FM7): `caller.film.getFilm` / `caller.film.signedUrl`.
    return caller.film as unknown as PendingFilmReads;
}

/** A made Film by its id, or null while FM7's `film.getFilm` is not there. */
export async function getFilm(
    caller: Caller,
    input: { childId: string; filmId: string },
): Promise<MadeFilm | null> {
    const read = pendingFilm(caller).getFilm;
    if (!read) return null;
    return read(input);
}

/** A short-lived URL to the mp4, or null while FM7's `film.signedUrl` is not there. */
export async function signedFilmUrl(
    caller: Caller,
    input: { childId: string; filmId: string },
): Promise<string | null> {
    const sign = pendingFilm(caller).signedUrl;
    if (!sign) return null;
    return (await sign(input)).url;
}

/**
 * Everything on one Child's shelf, oldest first. FM7's `library.list`
 * interleaves Books and Films; until it lands, the Books already read from
 * `library.listForChild` stand alone with the discriminator put on here.
 */
export async function listShelf(
    caller: Caller,
    childId: string,
    books: ShelfBook[],
): Promise<ShelfItem[]> {
    // TODO(FM7): `caller.library.list({ childId })`, and drop `books`.
    const list = (caller.library as unknown as PendingLibraryReads).list;
    if (list) return list({ childId });
    return books.map((book) => ({ kind: "book" as const, ...book }));
}

/**
 * Try again after a failed Film: a new Film Story from the frozen
 * Blueprint, nothing consumed (ADR 0013). Until FM6's `film.retry` is
 * there, the failed Story itself is sent back to `film.generate`, which
 * takes a failed Film Story again from the same confirmed Blueprint (FM4) —
 * the same Film, minus the fresh Story the ADR asks for.
 */
export async function retryFilm(
    client: TRPCClient<AppRouter>,
    input: { childId: string; storyId: string },
): Promise<{ storyId: string }> {
    // TODO(FM7): `client.film.retry.mutate(input)` (FM6 adds the procedure);
    // drop the `film.generate` fallback.
    const retry = (client.film as unknown as PendingFilmWrites).retry;
    if (retry) return retry.mutate(input);
    await client.film.generate.mutate(input);
    return { storyId: input.storyId };
}
