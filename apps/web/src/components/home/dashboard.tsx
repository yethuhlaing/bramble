"use client";

import { EmptyChildrenScene } from "@bramble/ui/components/brand/empty-states";
import { ScenarioCover } from "@bramble/ui/components/brand/scenario-cover";
import {
    ArrowMark,
    FilmMark,
    PlusMark,
    SparkMark,
} from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import {
    PageHeading,
    PageShell,
    SectionHeading,
    SquiggleWord,
} from "@/components/chrome/page";
import { ThreadList } from "@/components/stories/thread-list";
import type { HomeBook, HomeData, HomeStory } from "@/types/home";
import type { GalleryScenario, ThreadSummary } from "@/types/stories";

/**
 * Tonight — the first screen of the workbench.
 *
 * It is a desk, laid out for one job: start a story for one kid, or pick up
 * the one already going. The row of chips at the top says which kid; every
 * block under it is theirs. The big panel is the two front doors side by
 * side — say what is going on, or tap a ready-made Template. The column
 * beside it is what is unfinished and what they keep asking for again. The
 * strip at the foot is the shelf, as covers, so a glance says what this
 * family has. Under the Book's panel is the second door (ADR 0013): make a
 * film, with the Film tellings under way beside it.
 *
 * It used to be one tall Composer, a list, and three crayon tiles with no
 * pictures on them. A home screen with no way to say "for Theo", nothing to
 * tap on a tired night, and the real covers hidden behind flat colour was
 * a form, not a dashboard.
 */
export default function Dashboard({
    children,
    books,
    unfinished,
    scenarios,
    filmThreads,
}: HomeData) {
    const [picked, setPicked] = useState<string | null>(
        children[0]?.id ?? null,
    );

    if (children.length === 0) {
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

    const child = children.find((c) => c.id === picked) ?? children[0]!;
    const theirBooks = books.filter((b) => b.childId === child.id);
    const theirUnfinished = unfinished.filter((s) => s.childId === child.id);
    const theirFilmThreads = filmThreads.filter(
        (thread) => thread.childId === child.id,
    );

    // "Read again": the books they already come back to, most-read first.
    const favourites = [...theirBooks]
        .filter((b) => (b.rereadCount ?? 0) > 0)
        .sort((a, b) => (b.rereadCount ?? 0) - (a.rereadCount ?? 0))
        .slice(0, 3);

    // Three quick starts suited to this kid's age; the whole catalogue is
    // one tap further, inside the flow.
    const suited = scenarios.filter((s) => s.ageBands.includes(child.ageBand));
    const quick = (suited.length > 0 ? suited : scenarios).slice(0, 3);

    const hasContinue = theirUnfinished.length > 0 || favourites.length > 0;

    return (
        <PageShell>
            <ChildChips
                children={children}
                pickedId={child.id}
                onPick={setPicked}
            />

            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
                <div className="flex flex-col gap-6">
                    <Tonight
                        childId={child.id}
                        childName={child.name}
                        quick={quick}
                    />
                    <FilmDoor
                        childId={child.id}
                        childName={child.name}
                        threads={theirFilmThreads}
                    />
                </div>

                {hasContinue ? (
                    <aside className="sketch-panel flex flex-col divide-y divide-dashed divide-rule">
                        {theirUnfinished.length > 0 ? (
                            <ColumnBlock
                                title="On the desk"
                                note="Started, not finished."
                            >
                                <ul className="flex flex-col">
                                    {theirUnfinished
                                        .slice(0, 4)
                                        .map((story) => (
                                            <li key={story.id}>
                                                <DeskRow story={story} />
                                            </li>
                                        ))}
                                </ul>
                            </ColumnBlock>
                        ) : null}
                        {favourites.length > 0 ? (
                            <ColumnBlock
                                title="Read again"
                                note="The ones they keep asking for."
                            >
                                <ul className="flex flex-col">
                                    {favourites.map((book) => (
                                        <li key={book.id}>
                                            <FavouriteRow book={book} />
                                        </li>
                                    ))}
                                </ul>
                            </ColumnBlock>
                        ) : null}
                    </aside>
                ) : (
                    <aside className="border-rule text-muted-foreground rounded-lg border-2 border-dashed p-5 text-sm">
                        Nothing waiting for you. Whatever you start here shows
                        up in this corner until it is done.
                    </aside>
                )}
            </div>

            <Shelf
                childId={child.id}
                childName={child.name}
                books={theirBooks}
            />
        </PageShell>
    );
}

/* ----------------------------------------------------------------- the kids */

/**
 * Who tonight is for. One chip per kid, the picked one pressed onto the
 * page in the sketch system's solid crayon, and a quiet way to add another.
 */
function ChildChips({
    children,
    pickedId,
    onPick,
}: {
    children: HomeData["children"];
    pickedId: string;
    onPick: (id: string) => void;
}) {
    return (
        <nav
            aria-label="Which kid"
            className="flex flex-wrap items-center gap-2"
        >
            {children.map((child) => {
                const on = child.id === pickedId;
                return (
                    <button
                        key={child.id}
                        type="button"
                        onClick={() => onPick(child.id)}
                        aria-pressed={on}
                        className={`sketch-btn h-11 gap-2 rounded-full px-4 text-base ${
                            on ? "sketch-btn-solid" : "bg-card"
                        }`}
                    >
                        <Initial name={child.name} on={on} />
                        {child.name}
                        <span
                            className={`text-xs font-medium ${
                                on
                                    ? "text-primary-foreground/80"
                                    : "text-muted-foreground"
                            }`}
                        >
                            {child.ageBand}
                        </span>
                    </button>
                );
            })}
            <Link
                href="/children/new"
                className="text-muted-foreground hover:text-foreground inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold"
            >
                <PlusMark className="size-4" />
                Add a kid
            </Link>
        </nav>
    );
}

/** The crayon dot with the kid's first letter: the nearest thing to a face. */
const INITIAL_TONES = ["bg-coral", "bg-sage", "bg-sky", "bg-sun"] as const;

function Initial({ name, on }: { name: string; on: boolean }) {
    const letter = name.trim().charAt(0).toUpperCase() || "?";
    const tone = INITIAL_TONES[name.length % INITIAL_TONES.length];
    return (
        <span
            aria-hidden
            className={`flex size-7 items-center justify-center rounded-full text-sm font-bold ${
                on
                    ? "bg-paper/25 text-primary-foreground"
                    : `${tone} text-white`
            }`}
        >
            {letter}
        </span>
    );
}

/* --------------------------------------------------------------- tonight */

/**
 * The two front doors in one panel: the Composer (E17.1), one line now
 * rather than a page, and three Templates to tap instead of type. Both land
 * in the same flow, with the kid already named.
 */
function Tonight({
    childId,
    childName,
    quick,
}: {
    childId: string;
    childName: string;
    quick: GalleryScenario[];
}) {
    return (
        <section className="sketch-panel flex flex-col gap-5 px-5 py-5 md:px-7 md:py-6">
            <form
                action="/stories/new"
                method="get"
                className="flex flex-col gap-3"
            >
                <input type="hidden" name="child" value={childId} />
                {/* Named, now that there are two doors (ADR 0013). */}
                <p className="eyebrow text-coral">Make a book</p>
                <h1 className="text-2xl leading-tight md:text-3xl">
                    <label htmlFor="home-situation">
                        What&rsquo;s going on with{" "}
                        <SquiggleWord>{childName}</SquiggleWord> tonight?
                    </label>
                </h1>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
                    <input
                        id="home-situation"
                        name="situation"
                        type="text"
                        maxLength={600}
                        autoComplete="off"
                        placeholder="She's frightened of the hand dryer in public toilets…"
                        className="sketch-line bg-card font-display focus-visible:ring-ring h-13 min-w-0 flex-1 rounded-2xl px-5 text-lg outline-hidden focus-visible:ring-2"
                    />
                    <button
                        type="submit"
                        className="sketch-btn sketch-btn-solid h-13 shrink-0 gap-2 px-5 text-base"
                    >
                        <SparkMark className="size-5" />
                        Start here
                    </button>
                </div>
                <p className="text-muted-foreground text-sm">
                    In your words. We&rsquo;ll ask a couple of things back, then
                    show you the plan before anything is made.
                </p>
            </form>

            {quick.length > 0 ? (
                <div className="flex flex-col gap-3">
                    <p className="text-muted-foreground text-sm">
                        <span className="hand text-coral">or</span> start from
                        one of these —
                    </p>
                    <ul className="-mx-5 flex gap-3 overflow-x-auto px-5 pb-1 md:-mx-7 md:px-7 sm:grid sm:grid-cols-3 sm:overflow-visible">
                        {quick.map((item) => (
                            <li
                                key={item.id}
                                className="w-44 shrink-0 sm:w-auto"
                            >
                                <QuickStart item={item} childId={childId} />
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}
        </section>
    );
}

/**
 * The second door (ADR 0013): a Film, made blind from the same conversation.
 * Its own panel rather than a tab on the Book's, so the two are never
 * confused: a Book is read and corrected, a Film is confirmed and watched.
 * The Film tellings under way are listed here and nowhere else.
 */
function FilmDoor({
    childId,
    childName,
    threads,
}: {
    childId: string;
    childName: string;
    threads: ThreadSummary[];
}) {
    return (
        <section
            aria-label="Make a film"
            className="sketch-panel flex flex-col gap-4 px-5 py-5 md:px-7 md:py-6"
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="eyebrow text-sky">Make a film</p>
                    <h2 className="mt-1 text-2xl leading-tight">
                        A <SquiggleWord>film</SquiggleWord> for {childName}
                    </h2>
                    <p className="text-muted-foreground mt-1 text-sm">
                        The same story, read aloud over its pictures. You choose
                        the voice and confirm the plan; then it is made whole
                        and arrives on the shelf.
                    </p>
                </div>
                <Link
                    href={`/films/new?child=${childId}` as Route}
                    className="sketch-btn h-13 shrink-0 gap-2 bg-card px-5 text-base"
                >
                    <FilmMark className="size-5" />
                    Make a film
                </Link>
            </div>
            <ThreadList threads={threads} title="Films you were telling" />
        </section>
    );
}

function QuickStart({
    item,
    childId,
}: {
    item: GalleryScenario;
    childId: string;
}) {
    return (
        <Link
            href={`/stories/new?child=${childId}&scenario=${item.id}` as Route}
            className="sketch-line bg-card focus-visible:ring-ring group block h-full overflow-hidden rounded-2xl outline-hidden transition duration-base ease-gentle hover:-translate-y-1 hover:shadow-[0_12px_32px_-16px_color-mix(in_oklab,var(--ink)_28%,transparent)] focus-visible:ring-2 focus-visible:ring-offset-2"
        >
            <ScenarioCover
                category={item.category}
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="border-rule h-auto w-full border-b"
            />
            <span className="flex flex-col gap-0.5 px-4 py-3">
                <span className="font-display text-base leading-tight">
                    {item.title}
                </span>
                <span className="text-muted-foreground line-clamp-2 text-xs">
                    {item.blurb}
                </span>
            </span>
        </Link>
    );
}

/* -------------------------------------------------------------- continue */

function ColumnBlock({
    title,
    note,
    children,
}: {
    title: string;
    note: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-2 px-4 py-4">
            <div>
                <h2 className="text-lg leading-tight">{title}</h2>
                <p className="text-muted-foreground text-xs">{note}</p>
            </div>
            {children}
        </div>
    );
}

function DeskRow({ story }: { story: HomeStory }) {
    const film = story.form === "film";
    const badge =
        film && story.status === "generating"
            ? FILM_BADGE
            : STATUS_BADGE[story.status];
    return (
        <Link
            href={
                `${film ? "/films" : "/stories"}/${story.id}?child=${story.childId}` as Route
            }
            className="sketch-row -mx-2 px-2"
        >
            <Spine title={story.title} />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                    {story.title ?? (film ? "Untitled film" : "Untitled story")}
                </span>
                <span className="text-muted-foreground block text-xs leading-tight">
                    {badge ? (
                        <span
                            className={`${badge.tone} text-ink mr-1.5 inline-block rounded-full px-2 py-px font-medium`}
                        >
                            {badge.label}
                        </span>
                    ) : null}
                    {sinceLabel(story.updatedAt)}
                </span>
            </span>
            <ArrowMark className="text-muted-foreground size-4 shrink-0" />
        </Link>
    );
}

function FavouriteRow({ book }: { book: HomeBook }) {
    return (
        <Link
            href={`/library/${book.childId}/${book.id}` as Route}
            className="sketch-row -mx-2 px-2"
        >
            <Thumb book={book} />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                    {book.title ?? "Untitled"}
                </span>
                <span className="text-muted-foreground block text-xs leading-tight">
                    read {book.rereadCount}×
                </span>
            </span>
            <span className="sketch-line bg-paper text-ink flex size-8 shrink-0 items-center justify-center rounded-full">
                <PlayMark />
            </span>
        </Link>
    );
}

/* ----------------------------------------------------------------- shelf */

/**
 * The shelf as a strip: every Book this kid has, newest first, as the cover
 * it was drawn with. The real register is the Library; this is the glance.
 */
function Shelf({
    childId,
    childName,
    books,
}: {
    childId: string;
    childName: string;
    books: HomeBook[];
}) {
    return (
        <section className="mt-12">
            <SectionHeading
                kicker={`${childName}'s books, newest first.`}
                title="The shelf"
                action={
                    <Link
                        href={`/library/${childId}` as Route}
                        className="text-foreground inline-flex items-center gap-2 text-sm font-semibold"
                    >
                        <span className="scratch-underline">Your library</span>
                        <ArrowMark className="size-5" />
                    </Link>
                }
            />
            {books.length === 0 ? (
                <div className="border-rule text-muted-foreground rounded-lg border-2 border-dashed p-6">
                    Nothing on the shelf yet. Your first one takes about four
                    minutes — write a line above and we&rsquo;ll take it from
                    there.
                </div>
            ) : (
                <ul className="-mx-5 flex gap-4 overflow-x-auto px-5 pb-3 md:-mx-7 md:px-7">
                    {books.map((book, index) => (
                        <li key={book.id} className="w-32 shrink-0 md:w-36">
                            <Cover book={book} index={index} />
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

const COVER_TONES = ["bg-coral-soft", "bg-sage-soft", "bg-sky-soft"] as const;

function Cover({ book, index }: { book: HomeBook; index: number }) {
    const title = book.title ?? "Untitled story";
    return (
        <Link
            href={`/library/${book.childId}/${book.id}` as Route}
            aria-label={`Open “${title}”`}
            className="focus-visible:ring-ring block outline-hidden transition duration-base ease-gentle hover:-translate-y-2 focus-visible:ring-2 focus-visible:ring-offset-2 active:translate-y-0"
        >
            <span
                className={`sketch-line relative block h-44 w-full overflow-hidden rounded-l-sm rounded-r-xl shadow-[0_14px_28px_-14px_color-mix(in_oklab,var(--ink)_35%,transparent)] md:h-48 ${COVER_TONES[index % COVER_TONES.length]}`}
            >
                {book.coverUrl ? (
                    // Signed, short-lived R2 URLs: no loader, no proxy.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={book.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                    />
                ) : null}
                <span
                    aria-hidden
                    className="bg-ink/10 absolute inset-y-0 left-0 w-2.5"
                />
                <span className="bg-paper/90 text-ink absolute inset-x-0 bottom-0 truncate px-2 py-1.5 pl-3.5 text-center text-xs leading-tight font-semibold backdrop-blur-[2px]">
                    {title}
                </span>
            </span>
            <span className="text-muted-foreground mt-1.5 block text-center text-xs">
                {book.rereadCount === 0
                    ? "not read yet"
                    : `read ${book.rereadCount}×`}
            </span>
        </Link>
    );
}

/** A small cover beside a row. */
function Thumb({ book }: { book: HomeBook }) {
    const tone = COVER_TONES[(book.title?.length ?? 0) % COVER_TONES.length];
    return (
        <span
            aria-hidden
            className={`sketch-line relative block h-12 w-9 shrink-0 overflow-hidden rounded-l-[2px] rounded-r-md ${tone}`}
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
    );
}

/* ------------------------------------------------------------- the rest */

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

/** A Film on the desk is being filmed, not drawn, for most of its wait. */
const FILM_BADGE = { label: "Being filmed", tone: "bg-sky-soft" };

function PlayMark() {
    return (
        <svg
            viewBox="0 0 24 24"
            aria-hidden
            className="size-4"
            fill="var(--ink)"
        >
            <path d="M8 5.5v13l10-6.5z" />
        </svg>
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
