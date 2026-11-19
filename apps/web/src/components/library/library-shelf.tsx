import { EmptyLibraryScene } from "@bramble/ui/components/brand/empty-states";
import type { Route } from "next";
import Link from "next/link";

import {
    bookCountLabel,
    CharacterCard,
    HOTSPOT,
} from "@/components/character-card";
import type { Shelf, ShelfBook } from "@/server/library";

/**
 * The Library (W6): a drawn bookshelf, never a list and never a table.
 *
 * Every Book is a cover standing on a plank, left to right in the order it
 * was made — the Series as a Child would see it on a real shelf. The strip
 * scrolls horizontally, which is what makes it work on a phone: the shelf
 * does not become a column of rows, it stays a shelf you push along.
 *
 * Switching Children switches shelves. The switcher is the Home's own
 * character cards (`@/components/character-card`, extracted from W3's scene),
 * in their compact `chip` variant — the same drawn faces, so "Rosa" means the
 * same thing in both rooms.
 */

/** Cover grounds for Books with no Cover art yet — cycled along the shelf. */
const COVER_TONES = ["bg-coral-soft", "bg-sage-soft", "bg-sky-soft"] as const;

export default function LibraryShelf({ shelf }: { shelf: Shelf }) {
    const { child, children, books, bookCounts, isFixture } = shelf;

    return (
        <main className="min-h-svh bg-cream">
            <div className="mx-auto w-full max-w-5xl px-5 pt-8 pb-16 md:px-10">
                <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                    <div>
                        <h1 className="text-3xl md:text-4xl">
                            {child ? `${child.name}'s shelf` : "The Library"}
                        </h1>
                        <p className="mt-1 text-muted-foreground">
                            {books.length === 0
                                ? "Nothing on this shelf yet."
                                : `${bookCountLabel(books.length)}, oldest first.`}
                            {isFixture ? " (Showing an example shelf.)" : null}
                        </p>
                    </div>
                    <Link
                        href="/home"
                        className="font-display text-lg text-primary underline underline-offset-4"
                    >
                        Back to the room
                    </Link>
                </header>

                {children.length > 1 ? (
                    <nav aria-label="Choose a shelf" className="mt-6">
                        <ul className="flex flex-wrap gap-3">
                            {children.map((other) => (
                                <li key={other.id}>
                                    <CharacterCard
                                        child={other}
                                        variant="chip"
                                        selected={other.id === child?.id}
                                        href={
                                            `/library/${other.id}` as Route
                                        }
                                        caption={bookCountLabel(
                                            bookCounts[other.id] ?? 0,
                                        )}
                                        ariaLabel={`Show ${other.name}'s shelf — ${bookCountLabel(bookCounts[other.id] ?? 0).toLowerCase()}`}
                                    />
                                </li>
                            ))}
                        </ul>
                    </nav>
                ) : null}

                {books.length === 0 || !child ? (
                    <EmptyShelf childName={child?.name ?? null} />
                ) : (
                    <Shelves books={books} childId={child.id} />
                )}
            </div>
        </main>
    );
}

/** The plank and everything standing on it. */
function Shelves({ books, childId }: { books: ShelfBook[]; childId: string }) {
    return (
        <section
            aria-label="Bookshelf"
            className="mt-8 -mx-5 overflow-x-auto overscroll-x-contain px-5 md:-mx-10 md:px-10"
        >
            <div className="inline-flex min-w-full flex-col">
                <ol className="flex snap-x items-end gap-5 pt-6">
                    {books.map((book, index) => (
                        <li key={book.id} className="snap-start">
                            <BookOnShelf
                                book={book}
                                childId={childId}
                                index={index}
                            />
                        </li>
                    ))}
                </ol>
                {/* The plank: drawn once, as wide as the Books standing on it. */}
                <div
                    aria-hidden
                    className="mt-0 h-4 rounded-b-xl border-2 border-ink bg-secondary shadow-[0_6px_0_0_var(--ink)]"
                />
            </div>
        </section>
    );
}

/** One Book: a cover standing up, with its Cover art if it has any. */
function BookOnShelf({
    book,
    childId,
    index,
}: {
    book: ShelfBook;
    childId: string;
    index: number;
}) {
    const title = book.title ?? "Untitled story";
    const reads =
        book.rereadCount === 0
            ? "not read yet"
            : `read ${book.rereadCount} ${book.rereadCount === 1 ? "time" : "times"}`;

    return (
        <Link
            href={`/library/${childId}/${book.id}`}
            aria-label={`Open “${title}” — ${reads}`}
            className={`${HOTSPOT} w-36 shrink-0 md:w-44 hover:-translate-y-2 active:translate-y-0`}
        >
            <span
                className={`relative block h-52 w-full overflow-hidden rounded-l-sm rounded-r-xl border-2 border-ink shadow-[0_6px_0_0_var(--ink)] md:h-64 ${COVER_TONES[index % COVER_TONES.length]}`}
            >
                {book.coverUrl ? (
                    // Signed, short-lived R2 URLs (S13): no loader, no proxy.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={book.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                    />
                ) : null}
                {/* The spine: the edge a Book shows when it stands up. */}
                <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 w-3 border-r-2 border-ink bg-ink/10"
                />
                <span className="absolute inset-x-0 bottom-0 border-t-2 border-ink bg-paper/90 px-2 py-1.5 pl-4 text-center font-display text-sm leading-tight text-ink">
                    {title}
                </span>
            </span>
            <span className="mt-2 block text-center text-xs text-muted-foreground">
                {reads}
            </span>
        </Link>
    );
}

/** No Books yet: W1's drawn empty shelf, inviting the first story. */
function EmptyShelf({ childName }: { childName: string | null }) {
    return (
        <div className="mt-10 flex flex-col items-center gap-6 text-center">
            <EmptyLibraryScene
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="h-auto w-full max-w-sm"
            />
            <div className="max-w-md">
                <h2 className="text-2xl">The shelf is empty</h2>
                <p className="mt-1 text-muted-foreground">
                    {childName
                        ? `Make ${childName}'s first story and it will stand right here.`
                        : "Make a first story and it will stand right here."}
                </p>
            </div>
            <Link
                href={childName ? "/stories/new" : "/children/new"}
                className={`${HOTSPOT} rounded-3xl border-2 border-ink bg-primary px-7 py-3.5 font-display text-xl text-primary-foreground shadow-[0_6px_0_0_var(--ink)] hover:-translate-y-1 active:translate-y-0`}
            >
                {childName ? "Make the first story" : "Make the first profile"}
            </Link>
        </div>
    );
}
