import { TRPCError } from "@trpc/server";
import { notFound, redirect } from "next/navigation";

import StoryFlow from "@/components/stories/story-flow";
import { loadDesk } from "@/server/home";
import { createCaller, requireSession } from "@/server/session";

export const metadata = {
    title: "Your telling, so far",
};

/**
 * One Conversation, at its own address under the Home.
 *
 * This is the whole point of keeping a thread. A Guardian who closed the
 * laptop, followed a link or reloaded comes back to the same telling,
 * whatever it is about to become: the turns, the Brief, the plan if one was
 * written, and the Form they chose on the Blueprint.
 *
 * Which Child this thread belongs to is not in the URL, so it is found by
 * asking each Child the Guardian has: the thread resolves for exactly one
 * of them, and for nobody else's.
 */
export default async function ConversationPage({
    params,
}: {
    params: Promise<{ conversationId: string }>;
}) {
    const { conversationId } = await params;
    const session = await requireSession();
    const caller = await createCaller(session);
    const data = await loadDesk();

    let found: { childId: string; conversation: Conversation } | null = null;
    for (const child of data.children) {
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

    // A thread that already made its Story is finished talking: the
    // Story's own screen is where everything about it now happens. A Film
    // thread carries a draft Story from the fork on, so only one past
    // `draft` has left this screen.
    if (found.conversation.storyId) {
        if (found.conversation.form === "film") {
            const story = await caller.film.get({
                childId: found.childId,
                storyId: found.conversation.storyId,
            });
            if (story.status !== "draft") {
                redirect(`/films/${story.id}?child=${found.childId}`);
            }
        } else {
            redirect(
                `/stories/${found.conversation.storyId}?child=${found.childId}`,
            );
        }
    }

    return (
        <StoryFlow
            {...data}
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
