import { EmptyChildrenScene } from "@bramble/ui/components/brand/empty-states";
import {
    ArrowMark,
    BookMark,
    PlusMark,
    SparkMark,
} from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";

import {
    PageHeading,
    PageShell,
    SectionHeading,
    SquiggleWord,
} from "@/components/chrome/page";
import type { HomeBook, HomeData, HomeStory } from "@/types/home";

/**
 * Tonight — the first screen of the workbench.
 *
 * This page has one job: start a story, or pick up the one already going.
 * It used to have seven blocks, two of which ("Your latest", "Your kids")
 * were the Library and the Cast rendered a second time, and a cocoa band of
 * tallies above them that was really the landing page's stats strip wearing
 * this family's numbers. A home screen that restates two other screens is
 * not an overview, it is a duplicate — and the duplicate is the copy that
 * goes stale.
 *
 * What is left is the desk: the Composer, what is unfinished, and the books
 * this family keeps coming back to. The Library and the Cast are one click
 * away in the sidebar and are the real register of both.
 */
export default function Dashboard({ children, books, unfinished }: HomeData) {
    const hasChildren = children.length > 0;

    if (!hasChildren) {
        return (
            <PageShell>
                <PageHeading
                    kicker="Welcome to your workshop —"
                    title={
                        <>
                            Tell us about <SquiggleWord>your kid</SquiggleWord>.
                        </>
                    }
                    note="Everything you make here starts with them."
                />
                <FirstProfileInvitation />
            </PageShell>
        );
    }

    const byChild = new Map(children.map((c) => [c.id, c]));

    // "Read again" is the shelf's own answer to what tonight should be: the
    // books this family already comes back to, most-read first. A new family
    // has none, and the section simply does not appear.
    const favourites = [...books]
        .filter((b) => (b.rereadCount ?? 0) > 0)
        .sort((a, b) => (b.rereadCount ?? 0) - (a.rereadCount ?? 0))
        .slice(0, 3);

    return (
        <PageShell>
            <PageHeading
                kicker="Back at the desk —"
                title={
                    <>
                        What will you <SquiggleWord>make today</SquiggleWord>?
                    </>
                }
                note={`${countLabel(children.length)}, ${bookTally(books.length)}.`}
            />

            {/* The Composer (E17.1) is the only call to action on this page.
                There used to be a "New story" button in the heading as well,
                pointing at the same route — two front doors to one room, and
                the quieter one won. The textarea is the door now. */}
            <Composer
                childName={
                    children.length === 1 ? children[0]?.name : undefined
                }
            />

            {unfinished.length > 0 ? (
                <Section
                    title="On the desk"
                    note="Started, not finished. Pick one up where you left it."
                >
                    <ul className="sketch-panel divide-rule divide-y divide-dashed p-2">
                        {unfinished.map((story) => (
                            <li key={story.id}>
                                <Link
                                    href={
                                        `/stories/${story.id}?child=${story.childId}` as Route
                                    }
                                    className="sketch-row"
                                >
                                    <Spine title={story.title} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate font-semibold">
                                            {story.title ?? "Untitled story"}
                                        </span>
                                        <span className="text-muted-foreground block text-sm leading-tight">
                                            for{" "}
                                            {byChild.get(story.childId)?.name ??
                                                "someone"}{" "}
                                            · {sinceLabel(story.updatedAt)}
                                        </span>
                                    </span>
                                    <StatusBadge status={story.status} />
                                    <ArrowMark className="text-muted-foreground size-5 shrink-0" />
                                </Link>
                            </li>
                        ))}
                    </ul>
                </Section>
            ) : null}

            {favourites.length > 0 ? (
                <Section
                    title="Read again"
                    note="The ones they keep asking for."
                    action={<LibraryLink />}
                >
                    <ul className="grid gap-5 sm:grid-cols-3">
                        {favourites.map((book, index) => (
                            <li key={book.id}>
                                <BookCard
                                    book={book}
                                    index={index}
                                    childName={
                                        byChild.get(book.childId)?.name ?? ""
                                    }
                                />
                            </li>
                        ))}
                    </ul>
                </Section>
            ) : null}

            {/* With no favourites yet there is nothing under the Composer but
                the desk, so the shelf needs its own way in from here. Once a
                book has been re-read, "Read again" carries the same link in
                its heading and this disappears. */}
            {favourites.length === 0 ? (
                <div className="mt-10">
                    {books.length === 0 ? <EmptyShelf /> : <LibraryLink />}
                </div>
            ) : null}
        </PageShell>
    );
}

/**
 * One free-text entry, above everything else on the Home: what is going on
 * tonight, in the Guardian's own words. It opens a conversation rather than
 * a search — the flow picks these words up as the first thing said and asks
 * back from there (E17.1 revised).
 */
function Composer({ childName }: { childName?: string }) {
    return (
        <form
            action="/stories/new"
            method="get"
            className="sketch-panel flex flex-col gap-4 px-5 py-5 md:px-7"
        >
            <label htmlFor="home-situation" className="text-2xl md:text-3xl">
                What&rsquo;s going on with{" "}
                <SquiggleWord>{childName ?? "your kid"}</SquiggleWord> tonight?
            </label>
            <textarea
                id="home-situation"
                name="situation"
                rows={2}
                maxLength={600}
                placeholder="She's frightened of the hand dryer in public toilets…"
                className="sketch-line bg-card font-display focus-visible:ring-ring w-full rounded-2xl px-5 py-4 text-lg outline-hidden focus-visible:ring-2"
            />
            <div className="flex flex-wrap items-center gap-4">
                <button
                    type="submit"
                    className="sketch-btn sketch-btn-solid h-12 gap-2 px-5 text-base"
                >
                    <SparkMark className="size-5" />
                    Start here
                </button>
                <p className="text-muted-foreground text-sm">
                    In your words. We&rsquo;ll ask a couple of things back, then
                    show you the plan before anything is made.
                </p>
            </div>
        </form>
    );
}

function LibraryLink() {
    return (
        <Link
            href="/library"
            className="text-foreground inline-flex items-center gap-2 text-sm font-semibold"
        >
            <span className="scratch-underline">Your library</span>
            <ArrowMark className="size-5" />
        </Link>
    );
}

function countLabel(n: number): string {
    return `${n} ${n === 1 ? "kid" : "kids"}`;
}

/** The book half of the Home's subtitle, lowercase mid-sentence. */
function bookTally(n: number): string {
    if (n === 0) return "nothing made yet";
    return `${n} ${n === 1 ? "story" : "stories"} made`;
}

/**
 * How long ago, in the words a tired parent reads fastest. Deliberately
 * coarse: the exact timestamp of a bedtime story is never the question.
 */
export function sinceLabel(date: Date, now: Date = new Date()): string {
    const days = Math.floor((now.getTime() - date.getTime()) / 86_400_000);
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 7) return `${days} days ago`;
    if (days < 14) return "last week";
    if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
    return `${Math.floor(days / 30)} months ago`;
}

/* ------------------------------------------------------------- the furniture */

/**
 * A section of the page, headed in the landing page's voice: the hand-written
 * coral aside above, the line in heading type on a quiet rule, the page
 * action riding the same line.
 */
function Section({
    title,
    note,
    action,
    children,
}: {
    title: string;
    note: string;
    action?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <section className="mt-12">
            <SectionHeading kicker={note} title={title} action={action} />
            {children}
        </section>
    );
}

/** The crayon fields the favourites cycle through — one tile per crayon,
 *  exactly as the landing page's feature tiles do. */
const BOOK_TONES = ["bg-coral", "bg-sage", "bg-sky"] as const;

/**
 * A favourite as a loud crayon tile: the landing page's feature tile, owned
 * by a real book. White words on the crayon field, the mark sitting behind
 * them like chalk.
 */
function BookCard({
    book,
    childName,
    index,
}: {
    book: HomeBook;
    childName: string;
    index: number;
}) {
    return (
        <Link
            href={`/library/${book.childId}/${book.id}` as Route}
            className={`${BOOK_TONES[index % BOOK_TONES.length]} focus-visible:ring-ring relative flex h-full min-h-36 flex-col justify-end overflow-hidden rounded-[2rem] p-5 text-white outline-hidden transition-transform duration-200 hover:-translate-y-1 focus-visible:ring-2 focus-visible:ring-offset-2`}
        >
            <BookMark className="absolute -top-3 -right-3 size-24 rotate-12 text-white/20" />
            <span className="relative min-w-0">
                <span className="block truncate text-xl font-bold">
                    {book.title ?? "Untitled"}
                </span>
                <span className="block text-sm leading-tight text-white/85">
                    for {childName} · read {book.rereadCount}×
                </span>
            </span>
        </Link>
    );
}

/** The spine stub beside a row, so a list of stories still looks like books.
 *  Each spine takes a crayon from the box, the way the shelf's covers do. */
const SPINE_TONES = ["bg-coral", "bg-sun", "bg-sage", "bg-sky"] as const;

function Spine({ title }: { title: string | null }) {
    const length = title?.length ?? 0;
    const lean = (length % 3) - 1;
    return (
        <span
            aria-hidden="true"
            className={`${SPINE_TONES[length % SPINE_TONES.length]} sketch-line block h-10 w-3 shrink-0 rounded-[3px]`}
            style={{ rotate: `${lean * 3}deg` }}
        />
    );
}

/**
 * What a Story on the desk is waiting for. Three words at most: the row is a
 * way back into the work, not a status report.
 */
const STATUS_BADGE: Record<string, { label: string; tone: string }> = {
    generating: { label: "Being drawn", tone: "bg-sun-soft" },
    ready_for_review: { label: "Ready to look over", tone: "bg-sage-soft" },
    failed: { label: "Stopped", tone: "bg-coral-soft" },
};

function StatusBadge({ status }: { status: HomeStory["status"] }) {
    const badge = STATUS_BADGE[status];
    if (!badge) return null;
    return (
        <span
            className={`text-ink sketch-line hidden shrink-0 rounded-full px-3 py-0.5 text-sm font-medium sm:inline-flex ${badge.tone}`}
        >
            {badge.label}
        </span>
    );
}

function EmptyShelf() {
    return (
        <div className="border-rule flex flex-col items-start gap-4 rounded-lg border-2 border-dashed p-6">
            <p className="text-muted-foreground">
                Nothing on the shelf yet. Your first one takes about four
                minutes — write a line above and we&rsquo;ll take it from there.
            </p>
        </div>
    );
}

function FirstProfileInvitation() {
    return (
        <div className="flex flex-col items-start gap-6">
            <EmptyChildrenScene
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="ink-rough h-auto w-full max-w-xs"
            />
            <div className="max-w-md">
                <h2 className="text-2xl">Start with your kid</h2>
                <p className="text-muted-foreground mt-1">
                    Their name, their people, what they are into right now. That
                    is all you need to start making stories for them.
                </p>
            </div>
            <Link
                href="/children/new"
                className="sketch-btn sketch-btn-solid h-13 gap-2 px-6 text-base"
            >
                <PlusMark className="size-5" />
                Add your first kid
            </Link>
        </div>
    );
}
