import { EmptyLibraryScene } from "@bramble/ui/components/brand/empty-states";
import { FilmMark } from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";

import {
    bookCountLabel,
    CharacterCard,
    HOTSPOT,
} from "@/components/character-card";
import DownloadFilmButton from "@/components/films/download-film-button";
import { durationLabel, filmAspect } from "@/components/films/format";
import DownloadPdfButton from "@/components/library/download-pdf-button";
import {
    PageHeading,
    PageShell,
    SectionHeading,
    SquiggleWord,
} from "@/components/chrome/page";
import type { Shelf, ShelfBook } from "@/server/library";
import type { ShelfItem } from "@/types/films";

/**
 * The Library (W6): a drawn bookshelf, never a list and never a table.
 *
 * Every Book is a cover standing on a plank, left to right in the order it
 * was made — the Series as a Child would see it on a real shelf. The strip
 * scrolls horizontally, which is what makes it work on a phone: the shelf
 * does not become a column of rows, it stays a shelf you push along.
 *
 * A Film stands beside the Books in the order it was made (ADR 0013), as a
 * frame of its own Format with a film mark on it, so one Child's things
 * live together.
 *
 * Switching Children switches shelves. The switcher is the character cards
 * (`@/components/character-card`) in their compact `chip` variant — the
 * same drawn faces as the Kids page, so "Rosa" means the same thing in both
 * rooms. "Read again" sits under the shelf: the Home is for starting, the
 * Library is for finding.
 */

/** Cover grounds for Books with no Cover art yet — cycled along the shelf. */
const COVER_TONES = ["bg-coral-soft", "bg-sage-soft", "bg-sky-soft"] as const;

export default function LibraryShelf({ shelf }: { shelf: Shelf }) {
    const { child, children, books, items, bookCounts } = shelf;
    const films = items.filter((item) => item.kind === "film").length;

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
                    items.length === 0
                        ? "Nothing on this shelf yet."
                        : `${bookCountLabel(books.length)}${
                              films > 0
                                  ? ` and ${films} ${films === 1 ? "film" : "films"}`
                                  : ""
                          }, oldest first.`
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

            {items.length === 0 || !child ? (
                <EmptyShelf childName={child?.name ?? null} />
            ) : (
                <>
                    <Shelves items={items} childId={child.id} />
                    <ReadAgain books={books} childId={child.id} />
                </>
            )}
        </PageShell>
    );
}

/**
 * "Read again": the Books this Child already comes back to, most-read
 * first. It used to sit on the Home; the things a Child asks for belong
 * where the Books are. Nothing is drawn until something has been read twice
 * or more, because a list of one-read books is the shelf above, again.
 */
function ReadAgain({
    books,
    childId,
}: {
    books: ShelfBook[];
    childId: string;
}) {
    const favourites = [...books]
        .filter((book) => book.rereadCount > 0)
        .sort((a, b) => b.rereadCount - a.rereadCount)
        .slice(0, 3);
    if (favourites.length === 0) return null;

    return (
        <section className="mt-12">
            <SectionHeading
                kicker="The ones they keep asking for."
                title="Read again"
            />
            <ul className="flex flex-col gap-2">
                {favourites.map((book) => (
                    <li key={book.id}>
                        <Link
                            href={`/library/${childId}/${book.id}`}
                            className="sketch-row -mx-2 px-2"
                        >
                            <span
                                aria-hidden
                                className="sketch-line bg-sage-soft relative block h-12 w-9 shrink-0 overflow-hidden rounded-l-[2px] rounded-r-md"
                            >
                                {book.coverUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                        src={book.coverUrl}
                                        alt=""
                                        className="h-full w-full object-cover"
                                    />
                                ) : null}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold">
                                    {book.title ?? "Untitled story"}
                                </span>
                                <span className="text-muted-foreground block text-xs leading-tight">
                                    read {book.rereadCount}×
                                </span>
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** The plank and everything standing on it. */
function Shelves({ items, childId }: { items: ShelfItem[]; childId: string }) {
    // A Book's cover tone follows its place among the Books, so a Film
    // standing between two of them changes no Book's colour.
    let books = 0;
    return (
        <section
            aria-label="Bookshelf"
            className="-mx-5 overflow-x-auto overscroll-x-contain px-5 md:-mx-7 md:px-7"
        >
            <div className="inline-flex min-w-full flex-col">
                <ol className="flex snap-x items-end gap-5 pt-6">
                    {items.map((item) => (
                        <li
                            key={`${item.kind}-${item.id}`}
                            className="snap-start"
                        >
                            {item.kind === "film" ? (
                                <FilmOnShelf film={item} childId={childId} />
                            ) : (
                                <BookOnShelf
                                    book={item}
                                    childId={childId}
                                    index={books++}
                                />
                            )}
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

/**
 * One Film: a frame in its own Format standing beside the Books, the film
 * mark on it so it is never mistaken for a cover, and the mp4 to keep.
 */
function FilmOnShelf({
    film,
    childId,
}: {
    film: Extract<ShelfItem, { kind: "film" }>;
    childId: string;
}) {
    const title = film.title ?? "Untitled film";
    const portrait = film.format === "portrait";
    return (
        <div
            className={`flex shrink-0 flex-col items-center ${
                portrait ? "w-36 md:w-44" : "w-52 md:w-64"
            }`}
        >
            <Link
                href={`/films/${film.id}?child=${childId}` as Route}
                aria-label={`Watch “${title}” — ${durationLabel(film.durationSeconds)}`}
                className={`${HOTSPOT} w-full hover:-translate-y-2 active:translate-y-0`}
            >
                <span
                    className="sketch-line bg-ink relative block w-full overflow-hidden rounded-xl shadow-[0_14px_28px_-14px_color-mix(in_oklab,var(--ink)_35%,transparent)]"
                    style={{ aspectRatio: filmAspect(film.format) }}
                >
                    <span className="absolute inset-0 flex items-center justify-center">
                        <span className="bg-paper/90 text-ink flex size-12 items-center justify-center rounded-full">
                            <FilmMark className="size-6" aria-hidden />
                        </span>
                    </span>
                    <span className="bg-paper/90 text-ink absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-widest uppercase">
                        Film
                    </span>
                    <span className="bg-paper/90 text-ink absolute inset-x-0 bottom-0 px-2 py-1.5 text-center text-sm leading-tight font-semibold backdrop-blur-[2px]">
                        {title}
                    </span>
                </span>
                <span className="mt-2 block text-center text-xs text-muted-foreground">
                    {durationLabel(film.durationSeconds)}
                    {film.watermark ? " · free preview" : ""}
                </span>
            </Link>
            <DownloadFilmButton
                url={film.url}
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
                href={childName ? "/home" : "/children/new"}
                className="sketch-btn sketch-btn-solid px-7 py-3.5 text-base"
            >
                {childName ? "Make the first story" : "Make the first profile"}
            </Link>
        </div>
    );
}
