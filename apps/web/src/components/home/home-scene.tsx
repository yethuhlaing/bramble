import { EmptyChildrenScene } from "@bramble/ui/components/brand/empty-states";
import {
    ArrowMark,
    BookMark,
    PlusMark,
    ShelfMark,
    Squiggle,
} from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";

import { bookCountLabel, CharacterCard } from "@/components/character-card";
import { SiteFooter } from "@/components/chrome/site-footer";
import type { HomeBook, HomeData } from "@/fixtures/home";

/**
 * The Home: a page of the notebook, not a room.
 *
 * What was here before was an illustrated playroom whose furniture *was* the
 * navigation — point at the shelf to reach the Library, at the door to reach
 * your account. It was charming and it was wrong: the person signing in is a
 * parent, usually at night, usually in a hurry, and a hunt-the-hotspot screen
 * taxes exactly the attention they do not have. The child never sees this
 * page at all; they see the Book.
 *
 * So the Home is now a sketchbook spread with one obvious thing to do:
 *
 *   the stamp            → /stories/new   make a new story
 *   a pinned card each   → /children/[id] who the stories are about
 *   the drawn shelf      → /library       what you have made so far
 *
 * The drawing is all in the line: ink outlines, flat ink shadows, pencil in
 * the margins. Nothing moves on its own.
 */
export default function HomeScene({ children, books, isFixture }: HomeData) {
    const hasChildren = children.length > 0;

    return (
        <>
            <main className="mx-auto w-full max-w-5xl flex-1 px-5 pt-10 pb-20 md:px-8">
                <header className="max-w-2xl">
                    <h1 className="text-4xl leading-[1.05] md:text-5xl">
                        Tonight&rsquo;s story
                        <br />
                        <span className="scratch-underline">
                            starts with them
                        </span>
                        .
                    </h1>
                    <p className="hand mt-4 text-xl">
                        {hasChildren
                            ? `${countLabel(children.length)}, ${bookCountLabel(books.length).toLowerCase()}.`
                            : "Nobody on the page yet."}
                        {isFixture ? " (Showing example characters.)" : null}
                    </p>
                </header>

                {hasChildren ? (
                    <>
                        <MakeAStory />

                        <Section
                            title="Who the stories are about"
                            note="Tap a name to change what Bramble knows."
                        >
                            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {children.map((child) => {
                                    const count = books.filter(
                                        (book) => book.childId === child.id,
                                    ).length;
                                    return (
                                        <li key={child.id}>
                                            <CharacterCard
                                                child={child}
                                                href={
                                                    `/children/${child.id}` as Route
                                                }
                                                caption={bookCountLabel(count)}
                                                ariaLabel={`Open ${child.name}'s profile — ${bookCountLabel(count).toLowerCase()}`}
                                            />
                                        </li>
                                    );
                                })}
                                <li>
                                    <AddSomeone />
                                </li>
                            </ul>
                        </Section>

                        <Section
                            title="The Library"
                            note={
                                books.length === 0
                                    ? "Nothing on the shelf yet."
                                    : "Every book you have made, newest first."
                            }
                        >
                            <LibraryShelf books={books} />
                        </Section>
                    </>
                ) : (
                    <FirstProfileInvitation />
                )}
            </main>

            <SiteFooter />
        </>
    );
}

function countLabel(n: number): string {
    return `${n} ${n === 1 ? "character" : "characters"}`;
}

/* ------------------------------------------------------------- the page furniture */

/**
 * A section of the page, headed the way a notebook heads one: a short label
 * on a ruled line, with the aside in pencil underneath.
 */
function Section({
    title,
    note,
    children,
}: {
    title: string;
    note: string;
    children: React.ReactNode;
}) {
    return (
        <section className="mt-12">
            <div className="flex items-baseline gap-4">
                <h2 className="text-lg tracking-wide uppercase">{title}</h2>
                <hr className="sketch-rule flex-1" />
            </div>
            <p className="hand mt-1 mb-5">{note}</p>
            {children}
        </section>
    );
}

/**
 * The one stamped action on the page. There is deliberately no second button
 * at this weight: if a Guardian reads nothing else here, they should still
 * end up making a story.
 */
function MakeAStory() {
    return (
        <Link
            href="/stories/new"
            className="sketch-btn sketch-btn-solid mt-8 h-14 w-full gap-3 px-7 text-base sm:w-auto"
        >
            <BookMark className="size-6" />
            Make a new story
        </Link>
    );
}

function AddSomeone() {
    return (
        <Link
            href="/children/new"
            className="border-rule text-muted-foreground hover:text-foreground hover:border-ink focus-visible:ring-ring flex h-full min-h-[5.75rem] items-center justify-center gap-2 rounded-lg border-2 border-dashed outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--background)]"
        >
            <PlusMark className="size-5" />
            <span className="font-semibold text-base">Add someone</span>
        </Link>
    );
}

/**
 * The shelf, drawn: each Book is a spine, the strip scrolls sideways on a
 * phone, and the whole thing is one link to the Library. Spines carry the
 * title so the shelf is readable, not decorative.
 */
function LibraryShelf({ books }: { books: HomeBook[] }) {
    if (books.length === 0) {
        return (
            <Link
                href="/library"
                className="sketch-btn h-12 gap-2 px-5 text-sm"
            >
                <ShelfMark className="size-5" />
                Open the empty shelf
            </Link>
        );
    }

    const spines = books.slice(0, 8);

    return (
        <div className="sketch-panel overflow-hidden p-5">
            <ul className="flex items-end gap-2.5 overflow-x-auto pb-1">
                {spines.map((book, i) => (
                    <li key={book.id} className="shrink-0">
                        <Link
                            href={
                                `/library/${book.childId}/${book.id}` as Route
                            }
                            title={book.title ?? "Untitled"}
                            className="border-ink hover:bg-secondary focus-visible:ring-ring flex w-11 items-end justify-center rounded-sm border-2 outline-hidden transition-[height,background-color] focus-visible:ring-2"
                            style={{ height: `${132 + ((i * 13) % 34)}px` }}
                        >
                            <span className="line-clamp-4 w-[132px] origin-bottom-left translate-x-[13px] -rotate-90 py-1 text-left text-[11px] leading-tight font-semibold">
                                {book.title ?? "Untitled"}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>

            {/* The shelf board the spines stand on. */}
            <Squiggle className="text-ink mt-2 h-2 w-full" />

            <Link
                href="/library"
                className="text-foreground mt-4 inline-flex items-center gap-2 text-sm font-semibold"
            >
                <span className="scratch-underline">
                    All {books.length} {books.length === 1 ? "book" : "books"}
                </span>
                <ArrowMark className="size-5" />
            </Link>
        </div>
    );
}

function FirstProfileInvitation() {
    return (
        <div className="mt-10 flex flex-col items-start gap-6">
            <EmptyChildrenScene
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="ink-rough h-auto w-full max-w-xs"
            />
            <div className="max-w-md">
                <h2 className="text-2xl">Start with one child</h2>
                <p className="text-muted-foreground mt-1">
                    Their name, their people, what they are working through
                    right now. That is all Bramble needs to write the first one.
                </p>
            </div>
            <Link
                href="/children/new"
                className="sketch-btn sketch-btn-solid h-13 gap-2 px-6 text-base"
            >
                <PlusMark className="size-5" />
                Make the first profile
            </Link>
        </div>
    );
}
