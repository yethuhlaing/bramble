import { EmptyChildrenScene } from "@bramble/ui/components/brand/empty-states";
import {
    ArrowMark,
    BookMark,
    FaceMark,
    PlusMark,
    ShelfMark,
    SparkMark,
    StarMark,
} from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";

import { bookCountLabel, CharacterCard } from "@/components/character-card";
import {
    PageHeading,
    PageShell,
    SectionHeading,
    SquiggleWord,
} from "@/components/chrome/page";
import type { HomeBook, HomeChild, HomeData, HomeStory } from "@/fixtures/home";

/**
 * Tonight — the first screen of the workbench.
 *
 * What was here before was a page that behaved like the landing page one
 * screen later: a hero line, a row of cards, a drawn shelf, and the loud
 * footer under it. It looked like an advert for a product the reader had
 * already bought.
 *
 * This is an overview instead. Four figures across the top, so a parent can
 * see the state of the house in a glance; the books most likely to be read
 * again tonight; then the list of what has been written, newest first; then
 * who it was written for. Everything is still drawn — ink tiles, dashed
 * rules, pencil in the margins — but it is laid out as a dashboard, because
 * that is what it is.
 */
export default function Dashboard({
    children,
    books,
    unfinished,
    isFixture,
}: HomeData) {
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
    const rereads = books.reduce((n, b) => n + (b.rereadCount ?? 0), 0);
    const newest = books[0];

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
                note={
                    isFixture
                        ? "Showing example kids."
                        : `${countLabel(children.length)}, ${bookCountLabel(books.length).toLowerCase()}.`
                }
                actions={
                    <Link
                        href="/stories/new"
                        className="sketch-btn sketch-btn-solid h-12 gap-2 px-5 text-base"
                    >
                        <BookMark className="size-5" />
                        New story
                    </Link>
                }
            />

            {/* The Composer (E17.1): the front door, in the Guardian's own
                words. A plain form, because the Home is a server component
                and the story flow is where the words are read. */}
            <Composer
                childName={
                    children.length === 1 ? children[0]?.name : undefined
                }
            />

            {/* The landing page's cocoa band, holding this family's real
                figures instead of marketing placeholders. */}
            <div className="bg-cocoa text-cocoa-foreground grid grid-cols-2 gap-x-6 gap-y-8 rounded-[2.5rem] px-8 py-8 lg:grid-cols-4 lg:px-10">
                <Tile
                    label="Kids"
                    value={children.length}
                    Mark={FaceMark}
                    chip="bg-sky"
                />
                <Tile
                    label="Stories you've made"
                    value={books.length}
                    Mark={BookMark}
                    chip="bg-coral"
                />
                <Tile
                    label="Times read again"
                    value={rereads}
                    note={rereads > 0 ? "the real review" : "none yet"}
                    Mark={StarMark}
                    chip="bg-sun"
                />
                <Tile
                    label="Newest"
                    value={newest ? sinceLabel(newest.createdAt) : "—"}
                    note={newest?.title ?? "nothing made yet"}
                    Mark={SparkMark}
                    chip="bg-sage"
                />
            </div>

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

            <Section
                title="Your latest"
                note="Everything you've made, newest first."
                action={
                    books.length > 0 ? (
                        <Link
                            href="/library"
                            className="text-foreground inline-flex items-center gap-2 text-sm font-semibold"
                        >
                            <span className="scratch-underline">
                                Your library
                            </span>
                            <ArrowMark className="size-5" />
                        </Link>
                    ) : null
                }
            >
                {books.length === 0 ? (
                    <EmptyShelf />
                ) : (
                    <ul className="sketch-panel divide-rule divide-y divide-dashed p-2">
                        {books.slice(0, 6).map((book) => (
                            <li key={book.id}>
                                <Link
                                    href={
                                        `/library/${book.childId}/${book.id}` as Route
                                    }
                                    className="sketch-row"
                                >
                                    <Spine title={book.title} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate font-semibold">
                                            {book.title ?? "Untitled"}
                                        </span>
                                        <span className="text-muted-foreground block text-sm leading-tight">
                                            for{" "}
                                            {byChild.get(book.childId)?.name ??
                                                "someone"}{" "}
                                            · {sinceLabel(book.createdAt)}
                                        </span>
                                    </span>
                                    <RereadBadge
                                        count={book.rereadCount ?? 0}
                                    />
                                    <ArrowMark className="text-muted-foreground size-5 shrink-0" />
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </Section>

            <Section
                title="Your kids"
                note="Every story you make is built around one of them."
            >
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {children.map((child) => (
                        <li key={child.id}>
                            <CharacterCard
                                child={child}
                                href={`/children/${child.id}` as Route}
                                caption={bookCountLabel(
                                    books.filter((b) => b.childId === child.id)
                                        .length,
                                )}
                                ariaLabel={`Open ${child.name}'s profile`}
                            />
                        </li>
                    ))}
                    <li>
                        <AddSomeone />
                    </li>
                </ul>
            </Section>
        </PageShell>
    );
}

/**
 * One free-text entry, above everything else on the Home: what is going on
 * tonight, in the Guardian's own words. The shelf of Scenarios is still
 * there, one tap away in the flow, as examples of what this box accepts.
 */
function Composer({ childName }: { childName?: string }) {
    return (
        <form
            action="/stories/new"
            method="get"
            className="sketch-panel mb-8 flex flex-col gap-4 px-5 py-5 md:px-7"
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
                className="sketch-line bg-card w-full rounded-2xl px-5 py-4 font-display text-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            />
            <div className="flex flex-wrap items-center gap-4">
                <button
                    type="submit"
                    className="sketch-btn sketch-btn-solid h-12 gap-2 px-5 text-base"
                >
                    <SparkMark className="size-5" />
                    Find the story
                </button>
                <p className="text-muted-foreground text-sm">
                    In your words. We&rsquo;ll match it to one of our stories,
                    and show you the plan before anything is made.
                </p>
            </div>
        </form>
    );
}

function countLabel(n: number): string {
    return `${n} ${n === 1 ? "kid" : "kids"}`;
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
 * One figure in the cocoa band: a crayon chip holding its mark, the number in
 * the display face, the label and pencil note under it — the landing page's
 * stat, told with this family's numbers.
 */
function Tile({
    label,
    value,
    note,
    Mark,
    chip,
}: {
    label: string;
    value: React.ReactNode;
    note?: string;
    Mark: typeof BookMark;
    chip: string;
}) {
    return (
        <div className="flex min-w-0 items-center gap-4">
            <span
                className={`${chip} text-cocoa flex size-12 shrink-0 items-center justify-center rounded-2xl`}
            >
                <Mark className="size-6" />
            </span>
            <div className="min-w-0">
                <p className="font-display truncate text-2xl font-bold md:text-3xl">
                    {value}
                </p>
                <p className="text-cocoa-foreground/70 mt-0.5 text-sm">
                    {label}
                </p>
                {note ? (
                    <p className="text-cocoa-foreground/60 truncate text-xs leading-tight">
                        {note}
                    </p>
                ) : null}
            </div>
        </div>
    );
}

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

function RereadBadge({ count }: { count: number }) {
    if (count === 0) return null;
    return (
        <span className="text-muted-foreground hidden shrink-0 items-center gap-1 text-sm sm:inline-flex">
            <StarMark className="text-coral size-4" />
            {count}×
        </span>
    );
}

function EmptyShelf() {
    return (
        <div className="border-rule flex flex-col items-start gap-4 rounded-lg border-2 border-dashed p-6">
            <p className="text-muted-foreground">
                Nothing on the shelf yet. Your first one takes about four
                minutes.
            </p>
            <Link href="/stories/new" className="sketch-btn h-11 gap-2 px-5">
                <ShelfMark className="size-5" />
                Make your first story
            </Link>
        </div>
    );
}

function AddSomeone() {
    return (
        <Link
            href="/children/new"
            className="border-rule text-muted-foreground hover:text-foreground hover:border-ink focus-visible:ring-ring flex h-full min-h-[5.75rem] items-center justify-center gap-2 rounded-lg border-2 border-dashed outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--background)]"
        >
            <PlusMark className="size-5" />
            <span className="font-semibold text-base">Add a kid</span>
        </Link>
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
