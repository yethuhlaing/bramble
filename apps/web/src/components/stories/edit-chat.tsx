"use client";

import { Composer } from "@bramble/ui/components/composer";
import { Message } from "@bramble/ui/components/message";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

/**
 * Keep talking (ADR 0012): the Conversation, continued after the Preview.
 *
 * The same thread that made the Story, in the same voice, now able to act:
 * "page three is too scary", "add a bit where the dog comes too", "make it
 * a wide book at dusk". The editor answers with a line and, when there is
 * something to do, the Story goes back to the drawing desk for exactly the
 * pages it touched — the page refreshes into the same wait generation
 * shows, and comes back to the Preview when the change has landed.
 *
 * A turn that changes nothing (a question back, an explanation of what a
 * change would redo) just lands in the thread.
 *
 * This is one section of the Preview's side panel, always open: a Guardian
 * reading page four with a thought about it should not have to go and find
 * the place to say it. It fills whatever height its parent gives it.
 */
export default function EditChat({
    childId,
    storyId,
    childName,
}: {
    childId: string;
    storyId: string;
    childName: string;
}) {
    const trpc = useTRPC();
    const router = useRouter();
    const queryClient = useQueryClient();
    const [draft, setDraft] = useState("");
    const scrollRef = useRef<HTMLDivElement | null>(null);

    const thread = useQuery(
        trpc.story.editThread.queryOptions({ childId, storyId }),
    );
    const transcript = thread.data?.transcript ?? [];

    /** Shown as soon as it is sent; the server's copy replaces it. */
    const [pending, setPending] = useState<string | null>(null);

    const say = useMutation(
        trpc.story.edit.mutationOptions({
            onSuccess: async (result) => {
                setPending(null);
                if (result.outcome === "rejected") {
                    toast.error(
                        "We can't change the book in that direction. Say what you'd like different about it.",
                    );
                    return;
                }
                if (result.outcome === "routed") {
                    toast.error(
                        "That sounded like something more than a story can help with; please see the resources we have shown.",
                    );
                    return;
                }
                await queryClient.invalidateQueries({
                    queryKey: trpc.story.editThread.queryKey({
                        childId,
                        storyId,
                    }),
                });
                if (result.working) {
                    // The Story is at the drawing desk: the page shows the
                    // wait, then the Preview again with the change in it.
                    router.refresh();
                }
            },
            onError: (error) => {
                setPending(null);
                toast.error(error.message);
            },
        }),
    );

    // The thread opens at its foot and stays there as it grows: the newest
    // line is the one a Guardian is waiting on. Scrolled on the region
    // itself rather than `scrollIntoView`, which would also drag the page
    // around the panel on a phone.
    useEffect(() => {
        const region = scrollRef.current;
        if (!region) return;
        region.scrollTo({ top: region.scrollHeight, behavior: "instant" });
    }, [transcript.length, pending, say.isPending]);

    const send = () => {
        const text = draft.trim();
        if (text.length < 2 || say.isPending) return;
        setPending(text);
        setDraft("");
        say.mutate({ childId, storyId, text });
    };

    return (
        <section
            aria-label="Change the story"
            className="flex min-h-0 flex-1 flex-col"
        >
            <header className="px-5 pt-4 pb-2">
                <h2 className="type-h3">What should be different?</h2>
            </header>

            <div
                ref={scrollRef}
                aria-live="polite"
                className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 py-3"
            >
                {transcript.length === 0 && !pending ? (
                    <p className="type-small text-ink-3">
                        Say it the way you would to a friend: &ldquo;page two is
                        a bit scary&rdquo;, &ldquo;add a bit with the
                        dog&rdquo;, &ldquo;make it a wide book, at
                        bedtime&rdquo;. Only the pages you mention are redone.
                    </p>
                ) : null}
                {transcript.map((turn, index) => (
                    <Message key={index} role={turn.role}>
                        {turn.text}
                    </Message>
                ))}
                {pending ? (
                    <Message role="guardian" fresh>
                        {pending}
                    </Message>
                ) : null}
                {say.isPending ? (
                    <Message role="agent" streaming fresh>
                        {""}
                    </Message>
                ) : null}
            </div>

            <div className="flex flex-col gap-2 px-5 pt-2 pb-3">
                <Composer
                    value={draft}
                    onChange={setDraft}
                    onSubmit={send}
                    rows={2}
                    maxLength={600}
                    disabled={say.isPending}
                    aria-label={`What to change in ${childName}'s story`}
                    placeholder="Make page three gentler…"
                />
                <span className="type-small text-ink-3">
                    Changing the mood rewrites every page; changing the light,
                    season, place or shape redraws every picture. We&rsquo;ll
                    say so before doing either.
                </span>
            </div>
        </section>
    );
}
