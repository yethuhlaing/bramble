import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import DownloadFilmButton from "@/components/films/download-film-button";
import { FilmPlayer } from "@/components/films/film-player";
import FilmStopped from "@/components/films/film-stopped";
import GeneratingScene from "@/components/stories/generating-scene";
import { conversationHref } from "@/components/chrome/nav";
import { PageHeading, PageShell } from "@/components/chrome/page";
import { conversationOfFilmStory, loadFilmPage } from "@/server/film";

export const metadata = {
    title: "Your film",
};

/**
 * One Film's own screen (ADR 0013): the wait, the failure, or the player.
 *
 * A route rather than a step in the Home's flow because making a Film outlives
 * the tab that started it. The id is the Story's while it is being made and
 * the Film's once it is (the shelf and the email link to that), and
 * `loadFilmPage` reads it either way.
 *
 * `childId` rides in the query string because every Film procedure is a
 * `childProcedure` (ADR 0001).
 */
export default async function FilmPage({
    params,
    searchParams,
}: {
    params: Promise<{ filmId: string }>;
    searchParams: Promise<{ child?: string }>;
}) {
    const { filmId } = await params;
    const { child: childId } = await searchParams;

    if (!childId) {
        redirect("/home");
    }

    const page = await loadFilmPage(childId, filmId);

    if (page.kind === "missing") {
        notFound();
    }

    if (page.kind === "film") {
        const title = page.film.title ?? "Untitled film";
        return (
            <PageShell>
                <PageHeading
                    kicker="Made, and on the shelf —"
                    title={title}
                    actions={
                        <DownloadFilmButton
                            url={page.url}
                            className="sketch-btn bg-card px-4 py-2 text-sm outline-hidden disabled:pointer-events-none disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring"
                        />
                    }
                />
                <FilmPlayer film={page.film} url={page.url} />
                <p className="text-muted-foreground mt-6 text-center text-sm">
                    {page.film.watermark
                        ? "This is the free film, complete and watermarked. Unlocking takes the mark off."
                        : "Yours to keep and to send."}{" "}
                    <Link
                        href={`/library/${childId}`}
                        className="hand underline underline-offset-4 decoration-ink/25"
                    >
                        Back to the shelf
                    </Link>
                </p>
            </PageShell>
        );
    }

    const { story } = page;

    if (story.status === "draft") {
        // Still being told: the conversation owns it.
        const conversationId = await conversationOfFilmStory(childId, story.id);
        redirect(conversationId ? conversationHref(conversationId) : "/home");
    }

    if (story.status === "failed") {
        return (
            <FilmStopped
                childId={childId}
                storyId={story.id}
                title={story.title}
                reason={story.failureReason}
                refused={story.failureCode === "refused"}
            />
        );
    }

    if (story.status === "generating") {
        // The wait, which refreshes into the player once the stream closes.
        return (
            <GeneratingScene
                form="film"
                storyId={story.id}
                childId={childId}
                title={story.title}
                initial={{ written: [], illustrated: [], cover: false }}
            />
        );
    }

    // `film_ready` always has its `film` row, which `loadFilmPage` read
    // above; landing here means the row could not be read this time. Say
    // so rather than wait forever.
    return <OnItsWay childId={childId} title={story.title} />;
}

function OnItsWay({
    childId,
    title,
}: {
    childId: string;
    title: string | null;
}) {
    return (
        <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
            <h1 className="text-balance text-3xl">
                {title ? `${title} is made` : "The film is made"}
            </h1>
            <p className="text-muted-foreground max-w-md">
                It is being put on the shelf. Come back in a moment and it will
                play here.
            </p>
            <Link
                href={`/library/${childId}`}
                className="sketch-btn sketch-btn-solid px-7 py-3.5 text-base"
            >
                Go to the shelf
            </Link>
        </main>
    );
}
