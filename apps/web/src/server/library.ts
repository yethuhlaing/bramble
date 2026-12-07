import { listShelf } from "@/lib/film-api";
import type { ShelfItem } from "@/types/films";
import type { HomeBook, HomeChild } from "@/types/home";
import { createCaller, requireSession } from "@/server/session";

/**
 * Reading the Library for the signed-in Guardian (W6).
 *
 * Same contract as the Home (W3): the real routers — `child.list` and
 * `library.listForChild` (S13). A Guardian with no Books is a real state
 * with its own drawn empty shelf.
 */

/** One Book as the shelf draws it: the `library.listForChild` row. */
export type ShelfBook = Omit<HomeBook, "childId">;

export type Shelf = {
    /** Every Child this Guardian has, for the shelf switcher. */
    children: HomeChild[];
    /** The Child whose shelf this is, or null when `childId` is a stranger. */
    child: HomeChild | null;
    /** This Child's Books, oldest first — the Series in reading order. */
    books: ShelfBook[];
    /** Books and Films together, oldest first (ADR 0013): what stands on the plank. */
    items: ShelfItem[];
    /** Book count per Child id, so the switcher's cards carry their tally. */
    bookCounts: Record<string, number>;
};

/** Every Child, for the index route that picks a shelf to open. */
export async function loadChildren(): Promise<HomeChild[]> {
    const session = await requireSession();
    const caller = await createCaller(session);
    return caller.child.list();
}

/** One Child's shelf, plus the whole cast so the switcher can be drawn. */
export async function loadShelf(childId: string): Promise<Shelf> {
    const session = await requireSession();
    const caller = await createCaller(session);
    const children = await caller.child.list();
    const shelves = await Promise.all(
        children.map(async (c) => ({
            childId: c.id,
            // `listForChild` already returns created_at ASC (S13).
            books: await caller.library.listForChild({ childId: c.id }),
        })),
    );

    const bookCounts = Object.fromEntries(
        shelves.map((s) => [s.childId, s.books.length]),
    );
    const child = children.find((c) => c.id === childId) ?? null;
    const books = shelves.find((s) => s.childId === childId)?.books ?? [];
    return {
        children,
        child,
        books,
        items: child ? await listShelf(caller, child.id, books) : [],
        bookCounts,
    };
}
