import { Button } from "@bramble/ui/components/button";
import { Card } from "@bramble/ui/components/card";
import { Empty } from "@bramble/ui/components/empty";
import { Tag } from "@bramble/ui/components/tag";
import { Film, LibraryBig } from "lucide-react";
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
} from "@/components/chrome/page";
import type { Shelf, ShelfBook } from "@/server/library";
import type { ShelfItem } from "@/types/films";

/**
 * The Library (W6): a shelf, never a list and never a table.
 *
 * Every Book is a cover standing in the order it was made — the Series as a
 * Child would see it on a real shelf. The row scrolls horizontally, which is
 * what makes it work on a phone: the shelf does not become a column of
 * rows, it stays a shelf you push along.
 *
 * A Film stands beside the Books in the order it was made (ADR 0013), as a
 * frame of its own Format with a film mark on it, so one Child's things
 * live together.
 *
 * Switching Children switches shelves. The switcher is the character cards
 * (`@/components/character-card`) in their compact `chip` variant — the
 * same faces as the Kids page, so "Rosa" means the same thing in both
 * rooms. "Read again" sits under the shelf: the Home is for starting, the
 * Library is for finding.
 */
export default function LibraryShelf({ shelf }: { shelf: Shelf }) {
    const { child, children, books, items, bookCounts } = shelf;
    const films = items.filter((item) => item.kind === "film").length;

    return (
        <PageShell>
            <PageHeading
                kicker="Library"
                title={child ? `${child.name}’s shelf` : "The Library"}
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
                    <ul className="flex flex-wrap gap-2">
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
 * first. Nothing is drawn until something has been read twice or more,
 * because a list of one-read books is the shelf above, again.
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
            <SectionHeading title="Read again" />
            <ul className="flex flex-col gap-1">
                {favourites.map((book) => (
                    <li key={book.id}>
                        <Link
                            href={`/library/${childId}/${book.id}`}
                            className="flex items-center gap-4 rounded-xl px-3 py-2.5 transition-colors hover:bg-canvas-deep"
                        >
                            <span
                                aria-hidden
                                className="block h-12 w-9 shrink-0 overflow-hidden rounded-md bg-canvas-deep"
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
                                <span className="type-h3 block truncate">
                                    {book.title ?? "Untitled story"}
                                </span>
                                <span className="type-small block text-ink-3">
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

/** The shelf and everything standing on it. */
function Shelves({ items, childId }: { items: ShelfItem[]; childId: string }) {
    return (
        <Card tone="canvas" className="overflow-x-auto overscroll-x-contain">
            <ol
                aria-label="Bookshelf"
                className="flex snap-x items-start gap-5"
            >
                {items.map((item) => (
                    <li key={`${item.kind}-${item.id}`} className="snap-start">
                        {item.kind === "film" ? (
                            <FilmOnShelf film={item} childId={childId} />
                        ) : (
                            <BookOnShelf book={item} childId={childId} />
                        )}
                    </li>
                ))}
            </ol>
        </Card>
    );
}

/** One Book: a cover standing up, with its Cover art if it has any. */
function BookOnShelf({ book, childId }: { book: ShelfBook; childId: string }) {
    const title = book.title ?? "Untitled story";
    const reads =
        book.rereadCount === 0
            ? "not read yet"
            : `read ${book.rereadCount} ${book.rereadCount === 1 ? "time" : "times"}`;

    return (
        <div className="flex w-36 shrink-0 flex-col items-start md:w-44">
            <Link
                href={`/library/${childId}/${book.id}`}
                aria-label={`Open “${title}” — ${reads}`}
                className={`${HOTSPOT} w-full`}
            >
                <span className="block aspect-[3/4] w-full overflow-hidden rounded-xl bg-paper">
                    {book.coverUrl ? (
                        // Signed, short-lived R2 URLs (S13): no loader, no proxy.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={book.coverUrl}
                            alt=""
                            className="h-full w-full object-cover"
                        />
                    ) : null}
                </span>
                <span className="type-h3 mt-3 block truncate">{title}</span>
                <span className="type-small block text-ink-3">{reads}</span>
            </Link>
            {/* Nobody reads on the web; the PDF is the Book they keep. */}
            <DownloadPdfButton
                childId={childId}
                bookId={book.id}
                className="mt-2 -ml-3.5"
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
            className={`flex shrink-0 flex-col items-start ${
                portrait ? "w-36 md:w-44" : "w-52 md:w-64"
            }`}
        >
            <Link
                href={`/films/${film.id}?child=${childId}` as Route}
                aria-label={`Watch “${title}” — ${durationLabel(film.durationSeconds)}`}
                className={`${HOTSPOT} w-full`}
            >
                <span
                    className="relative block w-full overflow-hidden rounded-xl bg-ink"
                    style={{ aspectRatio: filmAspect(film.format) }}
                >
                    <span className="absolute inset-0 flex items-center justify-center">
                        <span className="flex size-12 items-center justify-center rounded-full bg-paper/90 text-ink">
                            <Film className="size-5" aria-hidden />
                        </span>
                    </span>
                    <Tag className="absolute top-2 left-2 h-6">Film</Tag>
                </span>
                <span className="type-h3 mt-3 block truncate">{title}</span>
                <span className="type-small block text-ink-3">
                    {durationLabel(film.durationSeconds)}
                    {film.watermark ? " · free preview" : ""}
                </span>
            </Link>
            <DownloadFilmButton url={film.url} className="mt-2 -ml-3.5" />
        </div>
    );
}

/** No Books yet: the empty shelf, inviting the first story. */
function EmptyShelf({ childName }: { childName: string | null }) {
    return (
        <Empty
            icon={<LibraryBig />}
            title="The shelf is empty"
            action={
                <Button
                    variant="outline"
                    render={
                        <Link href={childName ? "/home" : "/children/new"} />
                    }
                >
                    {childName
                        ? "Make the first story"
                        : "Make the first profile"}
                </Button>
            }
        >
            {childName
                ? `Make ${childName}'s first story and it will stand right here.`
                : "Make a first story and it will stand right here."}
        </Empty>
    );
}
