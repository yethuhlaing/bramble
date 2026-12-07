"use client";

import { Mascot } from "@bramble/ui/components/brand/mascot";
import { PencilMark } from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { filmMoment, filmStages, type FilmProgressData } from "./film-stages";
import { useStoryProgress } from "./use-story-progress";

/**
 * The wait (W5), redrawn.
 *
 * A Story takes a minute or two to make, and that minute is part of the
 * product. What it used to show was a grid of seven tiles, one per page,
 * each blinking through three states — accurate, and a lot of small things
 * moving at once in a dark room at bedtime. The information was right and
 * the shape was wrong: a parent waiting on a book does not want a dashboard
 * of it.
 *
 * So the screen is **one book, being made**. An open spread fills as the
 * work lands: ruled lines appear on the left page as pages are written, and
 * the right page takes colour as they are painted. Above it, the three
 * stages a book actually goes through — writing, painting, the cover — with
 * the current one lit. Underneath, one honest sentence and the counts.
 *
 * Nothing here is a timer and nothing is estimated. Every number is the
 * job's own (`/api/progress/[storyId]`), and the spread can only move when
 * a real page lands, so a stall looks like a stall.
 *
 * When the stream turns terminal the page refreshes: the server component
 * re-reads `story.get` and hands over to the Preview or to the failure.
 *
 * A Film (`form="film"`, ADR 0013) is the same wait with one more stage
 * after the drawing — the Pages are read aloud and then filmed — so the
 * stages are four and the terminal refresh lands on the Film's own page,
 * where the player or the failure with its reason and "Try again" is.
 */

/** What the server already knows, so the spread is right on first paint. */
export type GeneratingInitialState = {
    written: number[];
    illustrated: number[];
    cover: boolean;
};

export default function GeneratingScene({
    storyId,
    childId,
    title,
    initial,
    form = "book",
}: {
    storyId: string;
    childId: string;
    title: string | null;
    initial: GeneratingInitialState;
    /** Which door this came through (ADR 0013). */
    form?: "book" | "film";
}) {
    const router = useRouter();
    const film = form === "film";
    const { latest, finished } = useStoryProgress(storyId);
    const own = `${film ? "/films" : "/stories"}/${storyId}?child=${childId}` as Route;

    useEffect(() => {
        if (finished) router.refresh();
    }, [finished, router]);

    const failed = latest?.state === "failed";

    // The job's own account wins the moment it arrives; until then the
    // server's read of the Story stands in, so a reload mid-generation never
    // shows an empty desk for the pages that are already written.
    const written = latest?.data?.written ?? initial.written;
    const illustrated = latest?.data?.illustrated ?? initial.illustrated;
    const cover = latest?.data?.cover ?? initial.cover;
    const pageCount =
        latest?.data?.pageCount ??
        Math.max(initial.written.length, written.length);

    if (failed) {
        return <Stopped form={form} />;
    }

    return (
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-10 px-5 py-14">
            <header className="flex flex-col items-center gap-3 text-center">
                <Mascot
                    aria-hidden
                    role={undefined}
                    aria-label={undefined}
                    className="size-20 motion-safe:animate-bounce motion-safe:[animation-duration:3.2s]"
                />
                {/* A pencil in motion, always. Every other thing on the
                    screen is honest about real progress and so only moves
                    when a page lands; this one is the sign that the
                    screen is alive while the next one is being made. */}
                <span aria-hidden className="flex items-center gap-1.5">
                    {[0, 1, 2].map((dot) => (
                        <span
                            key={dot}
                            className="ink-dot size-2 rounded-full bg-coral/70"
                            style={{ animationDelay: `${dot * 160}ms` }}
                        />
                    ))}
                </span>
                <h1 className="text-balance text-3xl sm:text-4xl">
                    {title
                        ? `Making ${title}`
                        : film
                          ? "Making the film"
                          : "Making the story"}
                </h1>
                <p
                    className="max-w-sm text-muted-foreground"
                    aria-live="polite"
                >
                    {film
                        ? filmMoment(latest?.state, latest?.message)
                        : moment(latest?.state, latest?.message)}
                </p>
            </header>

            <Spread
                pageCount={pageCount}
                written={written.length}
                painted={illustrated.length + (cover ? 1 : 0)}
                cover={cover}
            />

            {film ? (
                <StageList
                    stages={filmStages(
                        latest?.data as FilmProgressData | undefined,
                    )}
                />
            ) : (
                <Stages
                    pageCount={pageCount}
                    written={written.length}
                    painted={illustrated.length}
                    cover={cover}
                />
            )}

            <Link
                href={own}
                className="text-sm text-muted-foreground underline underline-offset-4 decoration-ink/20 hover:text-ink"
            >
                Leave this open — or come back later
            </Link>
        </main>
    );
}

/**
 * One warm sentence for the state the job is actually in. The job's own
 * message ("page 3 of 6", "illustration 5 of 6", "cover") is the truth; this
 * only puts it in the product's voice.
 */
function moment(state?: string, message?: string): string {
    if (!message) {
        return state === "started"
            ? "Sharpening the pencils."
            : "Warming up the drawing desk.";
    }
    if (message.startsWith("page ")) {
        return `Writing ${message}.`;
    }
    if (message.startsWith("illustration ")) {
        return `Painting ${message.replace("illustration", "picture")}.`;
    }
    if (message === "cover") {
        return "Painting the cover last, the way a real book is made.";
    }
    return message;
}

/* -------------------------------------------------------------- the spread */

/** How many ruled lines a page of this book is drawn with. */
const RULES = 7;

/**
 * The book, open on the desk.
 *
 * The left page is the writing and the right page is the painting, because
 * that is the order the work happens in and a spread is the one picture of
 * a book everybody already holds. Both sides move in proportion to real
 * finished work — a line of ruling per page written, a band of colour per
 * picture painted — so the spread is never further along than the book.
 *
 * Before the plan arrives there is no honest number to draw, so the spread
 * is blank paper, breathing.
 */
function Spread({
    pageCount,
    written,
    painted,
    cover,
}: {
    pageCount: number;
    written: number;
    painted: number;
    cover: boolean;
}) {
    const unknown = pageCount < 1;
    const inked = unknown ? 0 : Math.round((written / pageCount) * RULES);
    const colour = unknown ? 0 : painted / (pageCount + 1);
    const writing = !unknown && written < pageCount;
    const painting = !unknown && !writing && !cover;

    return (
        <div className="w-full max-w-lg">
            <div
                role="img"
                aria-label={
                    unknown
                        ? "The pages are still being laid out"
                        : `${written} of ${pageCount} pages written, ${painted} of ${pageCount + 1} pictures painted`
                }
                className="sketch-panel relative grid aspect-[8/5] grid-cols-2 overflow-hidden rounded-[1.75rem] bg-card"
            >
                {/* The writing side. */}
                <div className="flex flex-col justify-center gap-[7%] px-[12%]">
                    {Array.from({ length: RULES }, (_, index) => {
                        const done = index < inked;
                        const next = index === inked && !unknown && writing;
                        return (
                            <span
                                key={index}
                                className={[
                                    "relative h-[3px] rounded-full transition-all duration-slow ease-gentle",
                                    done ? "bg-ink/45" : "bg-ink/10",
                                    next ? "ink-shimmer bg-ink/25" : "",
                                    // A written line stops short the way a
                                    // sentence does, so the page reads as
                                    // writing rather than as a bar chart.
                                    index % 3 === 2 ? "w-[72%]" : "w-full",
                                ].join(" ")}
                            >
                                {/* The pencil, on the line being written:
                                    the one thing that moves between pages
                                    landing, so a quiet minute still looks
                                    like work rather than a stall. */}
                                {next ? (
                                    <PencilMark
                                        aria-hidden
                                        className="ink-scribble absolute -top-3.5 right-0 size-6 text-sun"
                                    />
                                ) : null}
                            </span>
                        );
                    })}
                </div>

                {/* The painting side: a frame that takes colour from the
                    bottom up, and the cover's own mark once it is painted. */}
                <div className="flex items-center justify-center px-[10%]">
                    <div
                        className={`relative aspect-square w-full overflow-hidden rounded-2xl border-2 border-dashed border-ink/12 ${
                            painting ? "ink-shimmer" : ""
                        }`}
                    >
                        <div
                            className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-coral-soft via-sun-soft to-sage-soft transition-[height] duration-slow ease-gentle"
                            style={{ height: `${Math.round(colour * 100)}%` }}
                        />
                        {cover ? (
                            <span className="ink-pop absolute inset-0 flex items-center justify-center font-display text-xs text-ink/70">
                                cover
                            </span>
                        ) : null}
                        {!unknown && colour === 0 ? (
                            <span className="ink-breathe absolute inset-0 flex items-center justify-center text-xs text-muted-foreground/70">
                                {painting ? "mixing the paint…" : "still blank"}
                            </span>
                        ) : null}
                    </div>
                </div>

                {/* The spine. */}
                <span
                    aria-hidden
                    className="absolute inset-y-6 left-1/2 w-px -translate-x-1/2 bg-ink/10"
                />

                {unknown ? (
                    <span className="ink-breathe absolute inset-0 flex items-end justify-center pb-5 text-sm text-muted-foreground">
                        Laying out the pages…
                    </span>
                ) : null}
            </div>

            {!unknown ? (
                <p className="mt-4 text-center text-sm text-muted-foreground">
                    {written} of {pageCount} written · {painted} of{" "}
                    {pageCount + 1} painted
                </p>
            ) : null}
        </div>
    );
}

/* -------------------------------------------------------------- the stages */

/**
 * The three things that happen to a book, in order, with the current one
 * lit. It is a position, not a percentage: "we are painting now" is the
 * thing a Guardian wants at a glance, and it cannot run ahead of the work
 * because each stage turns on only once the one before it is finished.
 */
function Stages({
    pageCount,
    written,
    painted,
    cover,
}: {
    pageCount: number;
    written: number;
    painted: number;
    cover: boolean;
}) {
    const knows = pageCount > 0;
    const writingDone = knows && written >= pageCount;
    const paintingDone = knows && painted >= pageCount;

    const stages = [
        { label: "Writing", done: writingDone, now: !writingDone },
        {
            label: "Painting",
            done: paintingDone,
            now: writingDone && !paintingDone,
        },
        { label: "Cover", done: cover, now: paintingDone && !cover },
    ];

    return <StageList stages={stages} />;
}

/** The pills themselves: the Book's three or the Film's four, drawn alike. */
function StageList({
    stages,
}: {
    stages: Array<{ label: string; done: boolean; now: boolean }>;
}) {
    return (
        <ol className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
            {stages.map((stage, index) => (
                <li key={stage.label} className="flex items-center gap-3">
                    {index > 0 ? (
                        <span aria-hidden className="h-px w-6 bg-ink/15" />
                    ) : null}
                    <span
                        aria-current={stage.now ? "step" : undefined}
                        className={[
                            "rounded-full px-3 py-1 text-xs font-semibold tracking-tight transition duration-base ease-gentle",
                            stage.done
                                ? "bg-sage-soft text-ink"
                                : stage.now
                                  ? "ink-breathe bg-coral-soft text-ink"
                                  : "text-muted-foreground/70",
                        ].join(" ")}
                    >
                        {stage.label}
                        {stage.done ? " ✓" : ""}
                    </span>
                </li>
            ))}
        </ol>
    );
}

/* ------------------------------------------------------------- the failure */

/**
 * The pencil went down. The reason belongs to the Story's own screen, which
 * this page becomes the moment the stream closes — here there is only the
 * one thing worth saying while the refresh lands.
 */
function Stopped({ form }: { form: "book" | "film" }) {
    return (
        <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
            <h1 className="text-3xl">Pip put the pencil down</h1>
            <p className="text-muted-foreground">
                Nothing was shown to a child. You can try again whenever you
                like.
            </p>
            <Link
                href={form === "film" ? "/films/new" : "/stories/new"}
                className="sketch-btn sketch-btn-solid px-7 py-3.5 text-base"
            >
                Try again
            </Link>
        </main>
    );
}
