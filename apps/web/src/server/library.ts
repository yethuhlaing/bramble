import { FIXTURE_HOME, type HomeBook, type HomeChild } from "@/fixtures/home";
import { createCaller, requireSession } from "@/server/session";

/**
 * Reading the Library for the signed-in Guardian (W6).
 *
 * Same contract as the Home (W3): the real routers first — `child.list` and
 * `library.listForChild` (S13) — and the fixture shelf only when that read
 * *fails*. A Guardian with no Books is a real state with its own drawn empty
 * shelf, never something to paper over with invented titles.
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
    /** Book count per Child id, so the switcher's cards carry their tally. */
    bookCounts: Record<string, number>;
    /** True when the rows above are made up, so the scene can say so. */
    isFixture: boolean;
};

/** Every Child, for the index route that picks a shelf to open. */
export async function loadChildren(): Promise<{
    children: HomeChild[];
    isFixture: boolean;
}> {
    const session = await requireSession();
    try {
        const caller = await createCaller(session);
        return { children: await caller.child.list(), isFixture: false };
    } catch {
        return { children: FIXTURE_HOME.children, isFixture: true };
    }
}

/** One Child's shelf, plus the whole cast so the switcher can be drawn. */
export async function loadShelf(childId: string): Promise<Shelf> {
    const session = await requireSession();

    try {
        const caller = await createCaller(session);
        const children = await caller.child.list();
        const shelves = await Promise.all(
            children.map(async (c) => ({
                childId: c.id,
                // `listForChild` already returns created_at ASC (S13).
                books: await caller.library.listForChild({ childId: c.id }),
            })),
        );
        return assemble(
            children,
            childId,
            shelves.map((s) => ({ childId: s.childId, books: s.books })),
            false,
        );
    } catch {
        return assemble(
            FIXTURE_HOME.children,
            childId,
            FIXTURE_HOME.children.map((c) => ({
                childId: c.id,
                books: FIXTURE_HOME.books
                    .filter((book) => book.childId === c.id)
                    .map(({ childId: _childId, ...book }) => book)
                    .sort(
                        (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
                    ),
            })),
            true,
        );
    }
}

function assemble(
    children: HomeChild[],
    childId: string,
    shelves: Array<{ childId: string; books: ShelfBook[] }>,
    isFixture: boolean,
): Shelf {
    const bookCounts = Object.fromEntries(
        shelves.map((s) => [s.childId, s.books.length]),
    );
    return {
        children,
        child: children.find((c) => c.id === childId) ?? null,
        books: shelves.find((s) => s.childId === childId)?.books ?? [],
        bookCounts,
        isFixture,
    };
}
