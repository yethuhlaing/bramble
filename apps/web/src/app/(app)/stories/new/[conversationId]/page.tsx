import { TRPCError } from "@trpc/server";
import { notFound, redirect } from "next/navigation";

import StoryFlow from "@/components/stories/story-flow";
import { createCaller, requireSession } from "@/server/session";

export const metadata = {
    title: "Your story, so far",
};

/**
 * One Conversation, at its own address.
 *
 * This is the whole point of keeping a thread. The telling used to live in
 * the browser at `/stories/new`, which meant a Guardian who closed the tab,
 * followed a link or simply reloaded lost everything they had said — and had
 * no way to get back to it, because there was no "it" to get back to.
 *
 * The thread is a row, so this page rebuilds the screen from the server:
 * the turns, the Brief as the agent understood it, and the plan if one was
 * written. The Child comes from the thread rather than the query string,
 * because the thread is the Child's.
 */
export default async function ConversationPage({
    params,
}: {
    params: Promise<{ conversationId: string }>;
}) {
    const { conversationId } = await params;
    const session = await requireSession();
    const caller = await createCaller(session);

    const [children, scenarios] = await Promise.all([
        caller.child.list(),
        caller.scenario.list({}),
    ]);

    // Which Child this thread belongs to is not in the URL, so it is found
    // by asking each Child the Guardian has: the thread resolves for exactly
    // one of them, and for nobody else's.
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

    // A thread belongs to the door it was opened from (ADR 0013).
    if (found.conversation.form === "film") {
        redirect(`/films/new/${conversationId}`);
    }

    // A thread that already made its book is finished talking: its Story's
    // own screen is where everything about it now happens.
    if (found.conversation.storyId) {
        redirect(
            `/stories/${found.conversation.storyId}?child=${found.childId}`,
        );
    }

    return (
        <StoryFlow
            children={children}
            scenarios={scenarios}
            threads={[]}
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
