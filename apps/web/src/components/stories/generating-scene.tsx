"use client";

import { Mascot } from "@bramble/ui/components/brand/mascot";
import {
    PencilMark,
    SparkMark,
    TickMark,
} from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useStoryProgress } from "./use-story-progress";

/**
 * The wait (W5).
 *
 * A Story takes a minute or two to draw, and that minute is part of the
 * product: Pip is at the desk and the Guardian can watch the work arrive.
 * The progress is the job's own (`/api/progress/[storyId]`), never a fake
 * timer — an honest "illustration 3 of 6" is worth more than a smooth bar
 * that lies.
 *
 * What is drawn is the book itself, not a bar over it: one tile per Page,
 * each going blank → written → painted as the job reports it, and the Cover
 * last, the way a real book is made. A percentage is a number about the
 * work; this *is* the work, so a Guardian can see which Pages exist, see
 * that something is still moving, and see a stall for what it is.
 *
 * When the stream turns terminal the page refreshes: the server component
 * re-reads `story.get` and hands over to the Preview or to the failure.
 */

/** What the server already knows, so the grid is right on first paint. */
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
}: {
    storyId: string;
    childId: string;
    title: string | null;
    initial: GeneratingInitialState;
}) {
    const router = useRouter();
    const { latest, finished } = useStoryProgress(storyId);

    useEffect(() => {
        if (finished) router.refresh();
    }, [finished, router]);

    const failed = latest?.state === "failed";

    // The job's own account wins the moment it arrives; until then the
    // server's read of the Story stands in, so a reload mid-generation never
    // shows an empty desk for the Pages that are already written.
    const written = new Set(latest?.data?.written ?? initial.written);
    const illustrated = new Set(
        latest?.data?.illustrated ?? initial.illustrated,
    );
    const cover = latest?.data?.cover ?? initial.cover;
    const pageCount =
        latest?.data?.pageCount ??
        Math.max(initial.written.length, written.size);

    return (
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center gap-7 px-5 py-14 text-center">
            <Mascot
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="size-32 motion-safe:animate-bounce motion-safe:[animation-duration:2.4s]"
            />

            <div className="max-w-md">
                <p className="eyebrow text-coral">
                    {failed ? "Stopped" : "In the making"}
                </p>
                <h1 className="mt-2 text-balance text-3xl sm:text-4xl">
                    {failed
                        ? "Pip put the pencil down"
                        : title
                          ? `Pip is drawing ${title}`
                          : "Pip is drawing the story"}
                </h1>
                <p className="mt-2 text-muted-foreground" aria-live="polite">
                    {failed
                        ? "Nothing was shown to a child. You can try again whenever you like."
                        : moment(latest?.state, latest?.message)}
                </p>
            </div>

            {failed ? (
                <Link href="/stories/new" className={PRIMARY}>
                    Try again
                </Link>
            ) : (
                <Spread
                    pageCount={pageCount}
                    written={written}
                    illustrated={illustrated}
                    cover={cover}
                />
            )}

            <Link
                href={failed ? "/home" : `/stories/${storyId}?child=${childId}`}
                className="hand underline underline-offset-4 decoration-ink/25"
            >
                {failed
                    ? "Back to the Home"
                    : "Leave this open — or come back later"}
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

/* ------------------------------------------------------------- the spread */

type TileState = "waiting" | "written" | "painted";

/**
 * The book as it is being made: the Cover, then every Page. Nothing here is
 * the real artwork — art is Child content behind signed URLs and the
 * progress stream is not the place for it — so a finished tile is a drawn
 * stand-in, and the Preview a moment later is the first sight of the real
 * thing.
 *
 * Each state moves differently, so the desk can be read at a glance from
 * across a dark room: a page still queued breathes, the page being worked
 * on has a light passing over it and a pencil moving on it, and a finished
 * page pops into place and stays still. The thin rule underneath is the
 * same three states counted up — honest arithmetic over the job's own
 * events, never a timer.
 */
function Spread({
    pageCount,
    written,
    illustrated,
    cover,
}: {
    pageCount: number;
    written: Set<number>;
    illustrated: Set<number>;
    cover: boolean;
}) {
    // Before the first event the plan's size is unknown. An invented count
    // would be a lie of exactly the kind the bar used to tell, so the grid
    // shows the shape of a book and waits a beat.
    if (pageCount < 1) {
        return <WaitingForPlan />;
    }

    const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
    const painted = illustrated.size + (cover ? 1 : 0);
    const total = pageCount * 2 + 1; // every page written, every page painted, the cover
    const done = written.size + painted;

    return (
        <div className="w-full">
            <ul
                className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                aria-label="The pages of this story, as they are made"
            >
                <Tile
                    key="cover"
                    label="Cover"
                    index={0}
                    state={cover ? "painted" : "waiting"}
                />
                {pages.map((pageNumber) => (
                    <Tile
                        key={pageNumber}
                        label={`Page ${pageNumber}`}
                        index={pageNumber}
                        state={
                            illustrated.has(pageNumber)
                                ? "painted"
                                : written.has(pageNumber)
                                  ? "written"
                                  : "waiting"
                        }
                    />
                ))}
            </ul>

            <Rule done={done} total={total} />

            <p className="mt-2 text-sm font-semibold text-muted-foreground">
                {written.size} of {pageCount} written · {painted} of{" "}
                {pageCount + 1} painted
            </p>
        </div>
    );
}

/** The plan has not arrived, so the desk is empty paper, still breathing. */
function WaitingForPlan() {
    return (
        <div className="w-full">
            <ul aria-hidden className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[0, 1, 2, 3].map((slot) => (
                    <li
                        key={slot}
                        className="ink-breathe aspect-[3/4] rounded-2xl border-2 border-dashed border-ink/15 bg-card/40"
                        style={{ animationDelay: `${slot * 220}ms` }}
                    />
                ))}
            </ul>
            <p className="hand mt-3">Laying out the pages…</p>
        </div>
    );
}

/**
 * One hairline of progress under the grid. It counts finished work only —
 * a page written is one step, that page painted is another — so it can
 * never run ahead of the book.
 */
function Rule({ done, total }: { done: number; total: number }) {
    const percent = Math.round((done / total) * 100);
    return (
        <div
            className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-ink/8"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-label="How much of the book is finished"
        >
            <div
                className="h-full rounded-full bg-coral transition-[width] duration-slow ease-gentle"
                style={{ width: `${Math.max(percent, 2)}%` }}
            />
        </div>
    );
}

const STATE_LABEL: Record<TileState, string> = {
    waiting: "not started",
    written: "written, waiting to be painted",
    painted: "painted",
};

function Tile({
    label,
    index,
    state,
}: {
    label: string;
    index: number;
    state: TileState;
}) {
    return (
        <li
            className={[
                "relative flex aspect-[3/4] flex-col items-center justify-center gap-1.5",
                "rounded-2xl transition duration-slow ease-gentle",
                // A page that exists is paper on the desk; one still to come
                // is only pencilled in, a soft dashed promise.
                state === "waiting"
                    ? "border-2 border-dashed border-ink/15 bg-card/40"
                    : "sketch-panel",
                // The page being written has the light moving over it.
                state === "written" ? "ink-shimmer bg-sun-soft/50" : "",
                state === "painted" ? "bg-coral-soft" : "",
            ].join(" ")}
            style={
                {
                    // The queued pages breathe out of step with each other,
                    // so the grid looks alive rather than strobing.
                    "--shimmer-delay": `${index * 90}ms`,
                } as React.CSSProperties
            }
            aria-label={`${label}: ${STATE_LABEL[state]}`}
        >
            {state === "painted" ? (
                <TickMark aria-hidden className="ink-pop size-7 text-primary" />
            ) : state === "written" ? (
                <PencilMark
                    aria-hidden
                    className="ink-scribble size-7 text-ink"
                />
            ) : (
                <SparkMark
                    aria-hidden
                    className="ink-breathe size-6 text-ink/25"
                    style={{ animationDelay: `${index * 220}ms` }}
                />
            )}
            <span
                className={[
                    "font-display text-xs",
                    state === "waiting"
                        ? "text-muted-foreground/60"
                        : "text-muted-foreground",
                ].join(" ")}
            >
                {label}
            </span>
        </li>
    );
}

/* The one loud action on this screen: the orange crayon, solid. */
const PRIMARY = "sketch-btn sketch-btn-solid px-7 py-3.5 text-base";
