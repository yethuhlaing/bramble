"use client";

import { EmptyGeneratingScene } from "@bramble/ui/components/brand/empty-states";
import { Mascot } from "@bramble/ui/components/brand/mascot";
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
 * When the stream turns terminal the page refreshes: the server component
 * re-reads `story.get` and hands over to the Preview or to the failure.
 */

export default function GeneratingScene({
    storyId,
    childId,
    title,
}: {
    storyId: string;
    childId: string;
    title: string | null;
}) {
    const router = useRouter();
    const { latest, finished } = useStoryProgress(storyId);

    useEffect(() => {
        if (finished) router.refresh();
    }, [finished, router]);

    const failed = latest?.state === "failed";
    const ratio = latest?.ratio ?? 0;

    return (
        <main className="relative flex min-h-svh flex-col items-center justify-center gap-7 overflow-hidden bg-cream px-5 py-14 text-center">
            <EmptyGeneratingScene
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="pointer-events-none absolute inset-x-0 top-0 h-auto w-full max-w-3xl self-center opacity-30"
            />

            <Mascot
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="relative size-40 motion-safe:animate-bounce motion-safe:[animation-duration:2.4s]"
            />

            <div className="relative max-w-md">
                <h1 className="text-balance text-3xl sm:text-4xl">
                    {failed
                        ? "Pip put the pencil down"
                        : title
                          ? `Pip is drawing ${title}`
                          : "Pip is drawing the story"}
                </h1>
                <p className="mt-2 text-muted-foreground">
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
                <Thread ratio={ratio} label={latest?.message} />
            )}

            <Link
                href={failed ? "/home" : `/stories/${storyId}?child=${childId}`}
                className="relative font-display text-muted-foreground underline underline-offset-4"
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

/**
 * The progress thread: a drawn line with a bead that travels it. Not a
 * spinner and not a bar on white — it belongs to the same hand that drew Pip.
 */
function Thread({ ratio, label }: { ratio: number; label?: string }) {
    const percent = Math.round(Math.min(Math.max(ratio, 0), 1) * 100);

    return (
        <div
            className="relative w-full max-w-md"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={label ?? "Drawing the story"}
        >
            <div className="h-4 w-full rounded-full border-2 border-ink bg-paper">
                <div
                    className="h-full rounded-full bg-primary transition-[width] duration-slow ease-gentle"
                    style={{ width: `${percent}%` }}
                />
            </div>
            <p className="mt-2 font-semibold text-sm text-muted-foreground">
                {percent}% drawn
            </p>
        </div>
    );
}

const PRIMARY =
    "relative inline-flex items-center justify-center rounded-xl border-2 " +
    "border-ink bg-primary px-7 py-3.5 font-semibold text-base text-primary-foreground " +
    "shadow-[0_6px_0_0_var(--ink)] transition duration-base ease-gentle hover:-translate-y-1 " +
    "active:translate-y-0";
