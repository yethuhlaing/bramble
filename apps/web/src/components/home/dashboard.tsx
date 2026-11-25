import { EmptyChildrenScene } from "@bramble/ui/components/brand/empty-states";
import {
    ArrowMark,
    BookMark,
    PlusMark,
    ShelfMark,
    Squiggle,
    StarMark,
} from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";

import { bookCountLabel, CharacterCard } from "@/components/character-card";
import { PageHeading, PageShell } from "@/components/chrome/page";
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
                    title={
                        <>
                            Start with{" "}
                            <span className="scratch-underline">one child</span>
                            .
                        </>
                    }
                    note="Nobody on the page yet."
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
                title={
                    <>
                        Tonight&rsquo;s story{" "}
                        <span className="scratch-underline">
                            starts with them
                        </span>
                        .
                    </>
                }
                note={
                    isFixture
                        ? "Showing example characters."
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

            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Tile label="Characters" value={children.length} />
                <Tile label="Stories" value={books.length} />
                <Tile
                    label="Times read again"
                    value={rereads}
                    note={rereads > 0 ? "the real review" : "none yet"}
                />
                <Tile
                    label="Newest"
                    value={newest ? sinceLabel(newest.createdAt) : "—"}
                    note={newest?.title ?? "nothing written yet"}
                />
            </dl>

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
                                        <span className="hand text-muted-foreground block text-base leading-tight">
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
                    <ul className="grid gap-3 sm:grid-cols-3">
                        {favourites.map((book) => (
                            <li key={book.id}>
                                <BookCard
                                    book={book}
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
                title="Lately"
                note="Everything you have written, newest first."
                action={
                    books.length > 0 ? (
                        <Link
                            href="/library"
                            className="text-foreground inline-flex items-center gap-2 text-sm font-semibold"
                        >
                            <span className="scratch-underline">
                                The Library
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
                                        <span className="hand text-muted-foreground block text-base leading-tight">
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
                title="Who they are about"
                note="A story is written around one child at a time."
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

function countLabel(n: number): string {
    return `${n} ${n === 1 ? "character" : "characters"}`;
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

/** One figure, on paper. The number is the display face; the label is not. */
function Tile({
    label,
    value,
    note,
}: {
    label: string;
    value: React.ReactNode;
    note?: string;
}) {
    return (
        <div className="sketch-tile">
            <dt className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                {label}
            </dt>
            <dd className="font-display mt-1.5 truncate text-2xl leading-none md:text-3xl">
                {value}
            </dd>
            {note ? (
                <p className="hand text-muted-foreground mt-1 truncate text-base leading-tight">
                    {note}
                </p>
            ) : null}
        </div>
    );
}

/**
 * A section of the page, headed the way a notebook heads one: a short label
 * on a ruled line, with the aside in pencil underneath.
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
        <section className="mt-10">
            <div className="flex items-baseline gap-4">
                <h2 className="text-lg tracking-wide uppercase">{title}</h2>
                <hr className="sketch-rule flex-1" />
                {action}
            </div>
            <p className="hand mt-1 mb-4">{note}</p>
            {children}
        </section>
    );
}

/** A book as an object on the page: a drawn cover, a title, who it is for. */
function BookCard({ book, childName }: { book: HomeBook; childName: string }) {
    return (
        <Link
            href={`/library/${book.childId}/${book.id}` as Route}
            className="sketch-panel sketch-pinned hover:bg-secondary focus-visible:ring-ring flex h-full flex-col gap-3 p-4 outline-hidden transition-colors focus-visible:ring-2"
        >
            <span className="border-ink bg-secondary grid h-24 place-items-center rounded-md border-2">
                <BookMark className="text-muted-foreground size-9" />
            </span>
            <span className="min-w-0">
                <span className="block truncate font-semibold">
                    {book.title ?? "Untitled"}
                </span>
                <span className="hand text-muted-foreground block text-base leading-tight">
                    for {childName} · read {book.rereadCount}×
                </span>
            </span>
        </Link>
    );
}

/** The spine stub beside a row, so a list of stories still looks like books. */
function Spine({ title }: { title: string | null }) {
    const lean = ((title?.length ?? 0) % 3) - 1;
    return (
        <span
            aria-hidden="true"
            className="border-ink bg-secondary block h-10 w-3 shrink-0 rounded-[2px] border-2"
            style={{ rotate: `${lean * 3}deg` }}
        />
    );
}

/**
 * What a Story on the desk is waiting for. Three words at most: the row is a
 * way back into the work, not a status report.
 */
const STATUS_BADGE: Record<string, { label: string; tone: string }> = {
    generating: { label: "Being drawn", tone: "bg-secondary" },
    ready_for_review: { label: "Ready to look over", tone: "bg-primary/20" },
    failed: { label: "Stopped", tone: "bg-coral/20" },
};

function StatusBadge({ status }: { status: HomeStory["status"] }) {
    const badge = STATUS_BADGE[status];
    if (!badge) return null;
    return (
        <span
            className={`border-ink hand hidden shrink-0 rounded-full border-2 px-2.5 py-0.5 text-base sm:inline-flex ${badge.tone}`}
        >
            {badge.label}
        </span>
    );
}

function RereadBadge({ count }: { count: number }) {
    if (count === 0) return null;
    return (
        <span className="hand text-muted-foreground hidden shrink-0 items-center gap-1 text-base sm:inline-flex">
            <StarMark className="text-coral size-4" />
            {count}×
        </span>
    );
}

function EmptyShelf() {
    return (
        <div className="border-rule flex flex-col items-start gap-4 rounded-lg border-2 border-dashed p-6">
            <Squiggle className="text-rule h-2 w-40" aria-hidden="true" />
            <p className="text-muted-foreground">
                Nothing on the shelf yet. The first one takes about four
                minutes.
            </p>
            <Link href="/stories/new" className="sketch-btn h-11 gap-2 px-5">
                <ShelfMark className="size-5" />
                Write the first story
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
            <span className="font-semibold text-base">Add someone</span>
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
