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
                <h1 className="text-balance text-3xl sm:text-4xl">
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
                className="font-display text-muted-foreground underline underline-offset-4"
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
    // simply waits a beat.
    if (pageCount < 1) {
        return (
            <p className="font-display text-muted-foreground text-sm">
                Laying out the pages…
            </p>
        );
    }

    const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
    const painted = illustrated.size + (cover ? 1 : 0);

    return (
        <div className="w-full">
            <ul
                className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                aria-label="The pages of this story, as they are made"
            >
                <Tile
                    key="cover"
                    label="Cover"
                    state={cover ? "painted" : "waiting"}
                />
                {pages.map((pageNumber) => (
                    <Tile
                        key={pageNumber}
                        label={`Page ${pageNumber}`}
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
            <p className="mt-3 font-semibold text-muted-foreground text-sm">
                {written.size} of {pageCount} written · {painted} of{" "}
                {pageCount + 1} painted
            </p>
        </div>
    );
}

const STATE_LABEL: Record<TileState, string> = {
    waiting: "not started",
    written: "written, waiting to be painted",
    painted: "painted",
};

function Tile({ label, state }: { label: string; state: TileState }) {
    return (
        <li
            className={[
                "relative flex aspect-[3/4] flex-col items-center justify-center gap-1.5",
                "rounded-xl transition duration-base ease-gentle",
                state === "waiting"
                    ? "border-2 border-ink/25 border-dashed bg-paper/40"
                    : "border-2 border-ink bg-paper shadow-[0_4px_0_0_var(--ink)]",
                state === "painted" ? "bg-primary/15" : "",
            ].join(" ")}
            aria-label={`${label}: ${STATE_LABEL[state]}`}
        >
            {state === "painted" ? (
                <TickMark aria-hidden className="size-7 text-primary" />
            ) : state === "written" ? (
                <PencilMark
                    aria-hidden
                    className="size-7 text-ink motion-safe:animate-pulse"
                />
            ) : (
                <SparkMark aria-hidden className="size-6 text-ink/25" />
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

const PRIMARY =
    "relative inline-flex items-center justify-center rounded-xl border-2 " +
    "border-ink bg-primary px-7 py-3.5 font-semibold text-base text-primary-foreground " +
    "shadow-[0_6px_0_0_var(--ink)] transition duration-base ease-gentle hover:-translate-y-1 " +
    "active:translate-y-0";
