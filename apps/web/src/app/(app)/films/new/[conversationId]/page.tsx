import { TRPCError } from "@trpc/server";
import { notFound, redirect } from "next/navigation";

import StoryFlow from "@/components/stories/story-flow";
import { createCaller, requireSession } from "@/server/session";

export const metadata = {
    title: "Your film, so far",
};

/**
 * One Film Conversation, at its own address (ADR 0013; same reasoning as
 * `/stories/new/[conversationId]`): the thread is a row, so the screen is
 * rebuilt from the server — the turns, the Brief, the plan if written.
 *
 * A Film's Story exists from the first word, so having a `storyId` does not
 * mean the telling is over: only a Story past `draft` has left this screen
 * for its own page.
 */
export default async function FilmConversationPage({
    params,
}: {
    params: Promise<{ conversationId: string }>;
}) {
    const { conversationId } = await params;
    const session = await requireSession();
    const caller = await createCaller(session);

    const children = await caller.child.list();

    let found: { childId: string; conversation: Conversation } | null = null;
    for (const child of children) {
        try {
            const conversation = await caller.story.conversation({
                childId: child.id,
                conversationId,
            });
            found = { childId: child.id, conversation };
            break;
        } catch (error) {
            if (error instanceof TRPCError && error.code === "NOT_FOUND") {
                continue;
            }
            throw error;
        }
    }

    if (!found) {
        notFound();
    }

    // A thread belongs to the door it was opened from.
    if (found.conversation.form !== "film") {
        redirect(`/stories/new/${conversationId}`);
    }

    if (found.conversation.storyId) {
        const story = await caller.film.get({
            childId: found.childId,
            storyId: found.conversation.storyId,
        });
        if (story.status !== "draft") {
            redirect(`/films/${story.id}?child=${found.childId}`);
        }
    }

    return (
        <StoryFlow
            children={children}
            scenarios={[]}
            threads={[]}
            form="film"
            initialChildId={found.childId}
            conversation={found.conversation}
        />
    );
}

type Conversation = Awaited<
    ReturnType<
        Awaited<ReturnType<typeof createCaller>>["story"]["conversation"]
    >
>;
