import type { Ai, CallContext } from "@bramble/ai";
import {
    isLockedToHardFeeling,
    situationFrom,
    storedStoryline,
    storylineLockViolation,
    TOPIC_CATEGORIES,
    topicCategorySchema,
    type ConversationTurn,
    type StorylineInput,
    type TopicCategory,
} from "@bramble/story";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

/**
 * The heavy-topic lock, server-side (SM3).
 *
 * A Situation about loss, serious illness, separation, abuse or fear is
 * told as Hard feeling and nothing else. The rule is pure
 * (`isLockedToHardFeeling`); what lives here is the one model call that
 * puts a free-text Situation into a category, and the reading of the lock
 * back off the thread, which is the only place it is kept. A browser never
 * says whether a Story is locked.
 *
 * Crisis Routing is not this. It runs on every Guardian turn before a plan
 * exists, and is untouched.
 */

type Thread = {
    transcript: ConversationTurn[];
    storyline?: unknown;
};

const topicVerdictSchema = z.object({ topic: topicCategorySchema });

/**
 * The topic a Situation is about, or null when it could not be told.
 *
 * Any failure is null, and null is locked: a classifier that is down, or
 * answers something unreadable, can only ever make a Story gentler.
 */
export async function classifyTopic(
    ai: Ai,
    situation: string,
    ctx: CallContext,
): Promise<TopicCategory | null> {
    try {
        const { value } = await ai.text.generate(
            {
                role: "text.guard",
                schema: topicVerdictSchema,
                system: "You sort what a parent says their child is facing into one topic, for a children's storytelling product. When a situation touches a heavy topic at all, choose the heavy topic.",
                prompt: [
                    "Which topic is this situation about?",
                    "",
                    ...Object.entries(TOPIC_CATEGORIES).map(
                        ([topic, meaning]) => `- ${topic}: ${meaning}`,
                    ),
                    "",
                    "The situation:",
                    situation,
                ].join("\n"),
            },
            ctx,
        );
        return value.topic;
    } catch {
        return null;
    }
}

/**
 * Decides the lock for a plan about to be composed. The Situation is every
 * Guardian line of the thread; with no thread, or a thread with nothing
 * said (a Template filled in), there is no Situation to classify, and a
 * missing category is locked.
 */
export async function decideLock(
    ai: Ai,
    thread: Thread | null,
    ctx: CallContext,
): Promise<{ locked: boolean; topic: TopicCategory | null }> {
    const situation = thread ? situationFrom(thread.transcript) : "";
    if (situation.trim().length === 0) return { locked: true, topic: null };
    const topic = await classifyTopic(ai, situation, ctx);
    return { locked: isLockedToHardFeeling(topic), topic };
}

/**
 * The lock as decided when the thread's plan was written. A thread with no
 * Storyline on it — none written yet, written before Storylines existed, or
 * no thread at all — is locked.
 */
export function storedLock(thread: Thread | null): boolean {
    return storedStoryline(thread?.storyline)?.locked ?? true;
}

/** Why a locked Story's Shape cannot change, in the Guardian's terms. */
const LOCKED_SHAPE_REASON =
    "This story is about something heavy, so it is told as a hard feeling met; its shape cannot be changed";
const LOCKED_TAKEAWAY_REASON =
    "This story is about something heavy, so it carries no takeaway";

/**
 * Refuses a confirm that asks a locked Story for another Shape or for a
 * Takeaway. Refused, not corrected: a request carrying either has been
 * changed somewhere between the screen and here.
 */
export function assertStorylineConfirmable(
    proposed: StorylineInput | undefined,
    locked: boolean,
): void {
    const violation = storylineLockViolation(proposed, locked);
    if (!violation) return;
    throw new TRPCError({
        code: "BAD_REQUEST",
        message:
            violation === "shape"
                ? LOCKED_SHAPE_REASON
                : LOCKED_TAKEAWAY_REASON,
    });
}

/**
 * Refuses any switch of Shape on a locked Story (SM6), even one to Hard
 * feeling: a locked Blueprint offers no switch, so a request for one has
 * not come from it.
 */
export function assertShapeSwitchable(locked: boolean): void {
    if (!locked) return;
    throw new TRPCError({ code: "BAD_REQUEST", message: LOCKED_SHAPE_REASON });
}
