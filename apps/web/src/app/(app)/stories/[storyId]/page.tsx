import Link from "next/link";
import { redirect } from "next/navigation";

import GeneratingScene from "@/components/stories/generating-scene";
import StoryPreview from "@/components/stories/story-preview";
import UnfinishedScene from "@/components/stories/unfinished-scene";
import { FIXTURE_STORY } from "@/fixtures/stories";
import { createCaller, requireSession } from "@/server/session";

export const metadata = {
    title: "Your story",
};

/**
 * One Story's own screen: the wait, the Preview, and what comes after.
 *
 * It is a route and not a step inside `/stories/new` because generation
 * outlives the tab that started it — a Guardian can close the laptop and open
 * this URL an hour later. The Story's status decides which scene renders;
 * the statuses are S4's and S10's, and this only draws them.
 *
 * `childId` rides in the query string because every Story procedure is a
 * `childProcedure`: the Guardianship check is the permission model (ADR
 * 0001), so the Child must be named on every call.
 */
export default async function StoryPage({
    params,
    searchParams,
}: {
    params: Promise<{ storyId: string }>;
    searchParams: Promise<{ child?: string; demo?: string }>;
}) {
    const { storyId } = await params;
    const { child: childId, demo } = await searchParams;

    if (demo === "1" || storyId === FIXTURE_STORY.id) {
        return (
            <StoryPreview
                childId={FIXTURE_STORY.childId}
                storyId={FIXTURE_STORY.id}
                title={FIXTURE_STORY.title}
                dedication={FIXTURE_STORY.dedication}
                coverUrl={FIXTURE_STORY.coverUrl}
                pages={FIXTURE_STORY.pages}
                isFixture
            />
        );
    }

    if (!childId) {
        redirect("/stories/new");
    }

    const session = await requireSession();
    const caller = await createCaller(session);
    const story = await caller.story.get({ childId, storyId });

    if (story.status === "draft") {
        // Started but never sent to the drawing desk: the flow owns that.
        redirect("/stories/new");
    }

    if (story.status === "generating") {
        return (
            <GeneratingScene
                storyId={story.id}
                childId={childId}
                title={story.title}
                // What the Story already has, so a reload mid-generation
                // draws the Pages that exist instead of an empty desk while
                // it waits for the first event off the stream.
                initial={{
                    written: story.pages.map((page) => page.pageNumber),
                    illustrated: story.pages
                        .filter((page) => page.artKey !== null)
                        .map((page) => page.pageNumber),
                    cover: story.coverKey !== null,
                }}
            />
        );
    }

    if (story.status === "failed") {
        // A safety refusal is a full stop: nothing half-made is offered, and
        // `story.generate` would refuse to carry it on anyway. Any other stop
        // keeps the Pages that were written — each passed the same gate — and
        // offers to finish the rest.
        const refused = story.failureCode === "refused";
        if (refused || story.pages.length === 0) {
            return <Stopped reason={story.failureReason} />;
        }
        return (
            <UnfinishedScene
                childId={childId}
                storyId={story.id}
                title={story.title}
                reason={story.failureReason}
                pages={story.pages.map((page) => ({
                    pageNumber: page.pageNumber,
                    text: page.text,
                }))}
            />
        );
    }

    if (story.status === "finalised") {
        return <Bound title={story.title} />;
    }

    return (
        <StoryPreview
            childId={childId}
            storyId={story.id}
            title={story.title}
            dedication={story.dedication}
            coverUrl={story.coverUrl}
            pages={story.pages.map((page) => ({
                pageNumber: page.pageNumber,
                text: page.text,
                artUrl: page.artUrl,
            }))}
            isFixture={false}
        />
    );
}

/* ---------------------------------------------------------- the other ends */

const SHELL =
    "mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center";

/* The one loud action on a screen: the orange crayon, solid. */
const PRIMARY = "sketch-btn sketch-btn-solid px-7 py-3.5 text-base";

/**
 * Generation stopped. The reason is the Story's own Guardian-facing one (S4
 * sets it, including for a safety refusal), and nothing half-made is shown.
 */
function Stopped({ reason }: { reason: string | null }) {
    return (
        <main className={SHELL}>
            <h1 className="text-3xl">This one did not come out right</h1>
            <p className="text-muted-foreground">
                {reason ?? "Nothing was shown to a child."} You can start
                another whenever you like.
            </p>
            <Link href="/stories/new" className={PRIMARY}>
                Try another story
            </Link>
        </main>
    );
}

/**
 * Finalise already happened — the single warm confirmation moment, so this
 * is the one place the page earns a loud crayon field: a coral spread with
 * the door to the Library on it.
 */
function Bound({ title }: { title: string | null }) {
    return (
        <main className={SHELL}>
            <div className="bg-coral flex w-full flex-col items-center gap-5 rounded-[2rem] px-8 py-12 text-white shadow-[0_12px_32px_-16px_color-mix(in_oklab,var(--ink)_18%,transparent)]">
                <h1 className="text-balance text-4xl">
                    {title ? `${title} is a Book.` : "It is a Book now."}
                </h1>
                <p className="text-white/85">
                    It is on the shelf, exactly as you left it, ready to be
                    read together.
                </p>
                <Link
                    href="/library"
                    className="sketch-btn bg-paper text-ink px-7 py-3.5 text-base"
                >
                    Open the Library
                </Link>
            </div>
            <Link
                href="/home"
                className="hand underline underline-offset-4 decoration-ink/25"
            >
                Back to the Home
            </Link>
        </main>
    );
}
