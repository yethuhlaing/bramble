import { EmptyLibraryScene } from "@bramble/ui/components/brand/empty-states";
import type { Route } from "next";
import Link from "next/link";

import {
    bookCountLabel,
    CharacterCard,
    HOTSPOT,
} from "@/components/character-card";
import DownloadPdfButton from "@/components/library/download-pdf-button";
import { PageHeading, PageShell, SquiggleWord } from "@/components/chrome/page";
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
    const { child, children, books, bookCounts } = shelf;

    return (
        <PageShell>
            <PageHeading
                kicker="The ones they keep asking for —"
                title={
                    child ? (
                        <>
                            <SquiggleWord>{child.name}&rsquo;s</SquiggleWord>{" "}
                            shelf
                        </>
                    ) : (
                        <>
                            The <SquiggleWord>Library</SquiggleWord>
                        </>
                    )
                }
                note={
                    books.length === 0
                        ? "Nothing on this shelf yet."
                        : `${bookCountLabel(books.length)}, oldest first.`
                }
            />

            {children.length > 1 ? (
                <nav aria-label="Choose a shelf" className="mb-6">
                    <ul className="flex flex-wrap gap-3">
                        {children.map((other) => (
                            <li key={other.id}>
                                <CharacterCard
                                    child={other}
                                    variant="chip"
                                    selected={other.id === child?.id}
                                    href={`/library/${other.id}` as Route}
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
        </PageShell>
    );
}

/** The plank and everything standing on it. */
function Shelves({ books, childId }: { books: ShelfBook[]; childId: string }) {
    return (
        <section
            aria-label="Bookshelf"
            className="-mx-5 overflow-x-auto overscroll-x-contain px-5 md:-mx-7 md:px-7"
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
                {/* The plank: drawn once, as wide as the Books standing on it.
                    Cocoa, like the landing page's dark band — a warm wooden
                    shelf rather than an inked outline. */}
                <div
                    aria-hidden
                    className="bg-cocoa mt-0 h-4 rounded-b-xl shadow-[0_14px_28px_-16px_color-mix(in_oklab,var(--ink)_45%,transparent)]"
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
        <div className="flex w-36 shrink-0 flex-col items-center md:w-44">
            <Link
                href={`/library/${childId}/${book.id}`}
                aria-label={`Open “${title}” — ${reads}`}
                className={`${HOTSPOT} w-full hover:-translate-y-2 active:translate-y-0`}
            >
                <span
                    className={`sketch-line relative block h-52 w-full overflow-hidden rounded-l-sm rounded-r-xl shadow-[0_14px_28px_-14px_color-mix(in_oklab,var(--ink)_35%,transparent)] md:h-64 ${COVER_TONES[index % COVER_TONES.length]}`}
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
                        className="bg-ink/10 absolute inset-y-0 left-0 w-3"
                    />
                    <span className="bg-paper/90 text-ink absolute inset-x-0 bottom-0 px-2 py-1.5 pl-4 text-center text-sm leading-tight font-semibold backdrop-blur-[2px]">
                        {title}
                    </span>
                </span>
                <span className="mt-2 block text-center text-xs text-muted-foreground">
                    {reads}
                </span>
            </Link>
            {/* Nobody reads on the web; the PDF is the Book they keep. */}
            <DownloadPdfButton
                childId={childId}
                bookId={book.id}
                className="hand mt-1 cursor-pointer text-sm underline decoration-ink/25 underline-offset-4 disabled:opacity-60"
            />
        </div>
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
                className="sketch-btn sketch-btn-solid px-7 py-3.5 text-base"
            >
                {childName ? "Make the first story" : "Make the first profile"}
            </Link>
        </div>
    );
}
