import { Button } from "@bramble/ui/components/button";
import { Card } from "@bramble/ui/components/card";
import Link from "next/link";
import { redirect } from "next/navigation";

import GeneratingScene from "@/components/stories/generating-scene";
import StoryPreview from "@/components/stories/story-preview";
import UnfinishedScene from "@/components/stories/unfinished-scene";
import { createCaller, requireSession } from "@/server/session";

export const metadata = {
    title: "Your story",
};

/**
 * One Story's own screen: the wait, the Preview, and what comes after.
 *
 * It is a route and not a step inside the Home's flow because generation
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
    searchParams: Promise<{ child?: string }>;
}) {
    const { storyId } = await params;
    const { child: childId } = await searchParams;

    if (!childId) {
        redirect("/home");
    }

    const session = await requireSession();
    const caller = await createCaller(session);
    const story = await caller.story.get({ childId, storyId });
    const children = await caller.child.list();
    const childName =
        children.find((item) => item.id === childId)?.name ?? "your child";

    // A Film is never previewed or finalised (ADR 0013): it has its own page.
    if (story.form === "film") {
        redirect(`/films/${story.id}?child=${childId}`);
    }

    if (story.status === "draft") {
        // Started but never sent to the drawing desk: the flow owns that.
        redirect("/home");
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
            format={story.blueprint?.settings?.format ?? "portrait"}
            childName={childName}
            pages={story.pages.map((page) => ({
                pageNumber: page.pageNumber,
                text: page.text,
                artUrl: page.artUrl,
                textPlacement: page.textPlacement,
            }))}
        />
    );
}

/* ---------------------------------------------------------- the other ends */

const SHELL =
    "mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center";

/**
 * Generation stopped. The reason is the Story's own Guardian-facing one (S4
 * sets it, including for a safety refusal), and nothing half-made is shown.
 */
function Stopped({ reason }: { reason: string | null }) {
    return (
        <main className={SHELL}>
            <h1 className="type-h1">This one did not come out right</h1>
            <p className="text-ink-2">
                {reason ?? "Nothing was shown to a child."} You can start
                another whenever you like.
            </p>
            <Button size="lg" render={<Link href="/home" />}>
                Try another story
            </Button>
        </main>
    );
}

/**
 * Finalise already happened — the single warm confirmation moment, so this
 * is the one place the page earns its highlight card: a sage spread with
 * the door to the Library on it.
 */
function Bound({ title }: { title: string | null }) {
    return (
        <main className={SHELL}>
            <Card
                tone="sage"
                className="w-full items-center gap-5 rounded-[28px] px-8 py-12 md:p-12"
            >
                <h1 className="type-h1">
                    {title ? `${title} is a Book.` : "It is a Book now."}
                </h1>
                <p className="text-sage-deep">
                    It is on the shelf, exactly as you left it, ready to be read
                    together.
                </p>
                <Button size="lg" render={<Link href="/library" />}>
                    Open the Library
                </Button>
            </Card>
            <Button variant="ghost" render={<Link href="/home" />}>
                Back to the Home
            </Button>
        </main>
    );
}
