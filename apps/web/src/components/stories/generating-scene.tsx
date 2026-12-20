"use client";

import { Button } from "@bramble/ui/components/button";
import { Dot, Tag } from "@bramble/ui/components/tag";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { filmMoment, filmStages, type FilmProgressData } from "./film-stages";
import { useStoryProgress } from "./use-story-progress";

/**
 * The wait (W5).
 *
 * A Story takes a minute or two to make, and that minute is part of the
 * product. The screen is **one book, being made**: a row of page
 * placeholders that fill as the work lands, a sage bar underneath for the
 * whole, and the stages a book goes through — writing, painting, the
 * cover — with the current one lit. Under that, one honest sentence.
 *
 * Nothing here is a timer and nothing is estimated. Every number is the
 * job's own (`/api/progress/[storyId]`), and a page can only fill when a
 * real page lands, so a stall looks like a stall.
 *
 * When the stream turns terminal the page refreshes: the server component
 * re-reads `story.get` and hands over to the Preview or to the failure.
 *
 * A Film (`form="film"`, ADR 0013) is the same wait with one more stage
 * after the drawing — the Pages are read aloud and then filmed — so the
 * stages are four and the terminal refresh lands on the Film's own page,
 * where the player or the failure with its reason and "Try again" is.
 */

/** What the server already knows, so the pages are right on first paint. */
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
    const own =
        `${film ? "/films" : "/stories"}/${storyId}?child=${childId}` as Route;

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
        return <Stopped />;
    }

    return (
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-10 px-5 py-14">
            <header className="flex flex-col items-center gap-3 text-center">
                <h1 className="type-h1">
                    {title
                        ? `Making ${title}`
                        : film
                          ? "Making the film"
                          : "Making the story"}
                </h1>
                <p
                    className="type-small max-w-sm text-ink-3"
                    aria-live="polite"
                >
                    {film
                        ? filmMoment(latest?.state, latest?.message)
                        : moment(latest?.state, latest?.message)}
                </p>
            </header>

            <Pages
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

            <Button variant="ghost" size="sm" render={<Link href={own} />}>
                Leave this open — or come back later
            </Button>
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

/* --------------------------------------------------------------- the pages */

/** How many placeholders are drawn before the plan says how many pages. */
const GUESS = 6;

/**
 * The book's pages, side by side. A page written takes a faint fill, a page
 * painted takes the sage; the one being worked on shimmers. Under them, one
 * bar for the whole — both move only in proportion to real finished work,
 * so the row is never further along than the book.
 */
function Pages({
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
    const count = unknown ? GUESS : pageCount;
    const total = count * 2 + 1;
    const done = unknown ? 0 : written + painted;
    const working = !unknown && done < total;

    return (
        <div className="flex w-full max-w-lg flex-col gap-4">
            <div
                role="img"
                aria-label={
                    unknown
                        ? "The pages are still being laid out"
                        : `${written} of ${pageCount} pages written, ${painted} of ${pageCount + 1} pictures painted`
                }
                className="grid gap-2"
                style={{
                    gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
                }}
            >
                {Array.from({ length: count }, (_, index) => {
                    const isWritten = index < written;
                    const isPainted = index < painted - (cover ? 1 : 0);
                    const next =
                        working &&
                        (index === written ||
                            (written >= count && index === painted));
                    return (
                        <span
                            key={index}
                            className={[
                                "aspect-[3/4] rounded-2xl transition-colors duration-slow ease-gentle",
                                isPainted
                                    ? "bg-sage-soft"
                                    : isWritten
                                      ? "bg-canvas-deep"
                                      : "bg-hairline-2",
                                next || unknown ? "shimmer" : "",
                            ].join(" ")}
                            style={
                                {
                                    "--shimmer-delay": `${index * 120}ms`,
                                } as React.CSSProperties
                            }
                        />
                    );
                })}
            </div>

            <div className="h-1 overflow-hidden rounded-full bg-hairline-2">
                <div
                    className="h-full rounded-full bg-sage transition-[width] duration-slow ease-gentle"
                    style={{
                        width: `${unknown ? 0 : Math.round((done / total) * 100)}%`,
                    }}
                />
            </div>

            <p className="type-small text-center text-ink-3">
                {unknown
                    ? "Laying out the pages…"
                    : `${written} of ${pageCount} written · ${painted} of ${pageCount + 1} painted`}
            </p>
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
        <ol className="flex flex-wrap items-center justify-center gap-2">
            {stages.map((stage) => (
                <li key={stage.label}>
                    <Tag
                        aria-current={stage.now ? "step" : undefined}
                        className={
                            stage.done
                                ? "text-ink"
                                : stage.now
                                  ? "breathe text-ink"
                                  : "text-ink-3"
                        }
                    >
                        <Dot tone={stage.done ? "sage" : "ink"} />
                        {stage.label}
                    </Tag>
                </li>
            ))}
        </ol>
    );
}

/* ------------------------------------------------------------- the failure */

/**
 * The job stopped. The reason belongs to the Story's own screen, which this
 * page becomes the moment the stream closes — here there is only the one
 * thing worth saying while the refresh lands.
 */
function Stopped() {
    return (
        <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
            <h1 className="type-h1">This one stopped</h1>
            <p className="text-ink-2">
                Nothing was shown to a child. You can try again whenever you
                like.
            </p>
            <Button size="lg" render={<Link href="/home" />}>
                Try again
            </Button>
        </main>
    );
}
