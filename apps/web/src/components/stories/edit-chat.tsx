"use client";

import { Mascot } from "@bramble/ui/components/brand/mascot";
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
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState("");
    const endRef = useRef<HTMLDivElement | null>(null);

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

    useEffect(() => {
        if (open) {
            endRef.current?.scrollIntoView({ block: "end" });
        }
    }, [open, transcript.length, pending, say.isPending]);

    const send = () => {
        const text = draft.trim();
        if (text.length < 2 || say.isPending) return;
        setPending(text);
        setDraft("");
        say.mutate({ childId, storyId, text });
    };

    if (!open) {
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="fixed right-4 bottom-20 z-30 flex items-center gap-2 rounded-full border-2 border-ink bg-paper px-4 py-2.5 font-semibold text-sm text-ink shadow-[0_4px_0_0_var(--ink)] transition duration-base ease-gentle hover:-translate-y-0.5 active:translate-y-0 sm:bottom-6"
            >
                <Mascot
                    aria-hidden
                    role={undefined}
                    aria-label={undefined}
                    className="size-6"
                />
                Change something
            </button>
        );
    }

    return (
        <aside
            aria-label="Change the story"
            className="fixed inset-x-0 bottom-0 z-30 flex max-h-[70svh] flex-col rounded-t-3xl border-2 border-ink bg-background shadow-[0_-8px_32px_-16px_rgba(0,0,0,0.4)] sm:inset-x-auto sm:top-20 sm:right-4 sm:bottom-4 sm:max-h-none sm:w-96 sm:rounded-3xl"
        >
            <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
                <div>
                    <p className="eyebrow text-coral">Keep talking</p>
                    <h2 className="text-lg">What should be different?</h2>
                </div>
                <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close"
                    className="rounded-full border border-ink/20 px-3 py-1 text-sm"
                >
                    Close
                </button>
            </header>

            <section
                aria-live="polite"
                className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-3"
            >
                {transcript.length === 0 && !pending ? (
                    <p className="text-sm text-muted-foreground">
                        Say it the way you would to a friend: &ldquo;page two is
                        a bit scary&rdquo;, &ldquo;add a bit with the
                        dog&rdquo;, &ldquo;make it a wide book, at
                        bedtime&rdquo;. Only the pages you mention are redone.
                    </p>
                ) : null}
                {transcript.map((turn, index) => (
                    <Line key={index} role={turn.role} text={turn.text} />
                ))}
                {pending ? <Line role="guardian" text={pending} /> : null}
                {say.isPending ? (
                    <p className="flex items-center gap-1.5 self-start rounded-[1.2rem] rounded-bl-md bg-card px-4 py-3 sketch-line">
                        <span className="sr-only">Thinking</span>
                        {[0, 1, 2].map((dot) => (
                            <span
                                key={dot}
                                aria-hidden
                                className="ink-dot size-2 rounded-full bg-ink/50"
                                style={{ animationDelay: `${dot * 160}ms` }}
                            />
                        ))}
                    </p>
                ) : null}
                <div ref={endRef} />
            </section>

            <form
                className="flex flex-col gap-2 px-5 pt-2 pb-5"
                onSubmit={(event) => {
                    event.preventDefault();
                    send();
                }}
            >
                <div className="sketch-panel flex items-end gap-2 p-2">
                    <textarea
                        value={draft}
                        rows={2}
                        maxLength={600}
                        disabled={say.isPending}
                        aria-label={`What to change in ${childName}'s story`}
                        placeholder="Make page three gentler…"
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.shiftKey) {
                                event.preventDefault();
                                send();
                            }
                        }}
                        className="w-full flex-1 resize-none bg-transparent px-2 py-1.5 text-base leading-relaxed outline-hidden placeholder:text-muted-foreground/70 disabled:opacity-60"
                    />
                    <button
                        type="submit"
                        disabled={draft.trim().length < 2 || say.isPending}
                        className="sketch-btn sketch-btn-solid shrink-0 px-4 py-2 text-sm disabled:opacity-60"
                    >
                        Send
                    </button>
                </div>
                <span className="text-xs text-muted-foreground">
                    Changing the mood rewrites every page; changing the light,
                    season, place or shape redraws every picture. We&rsquo;ll
                    say so before doing either.
                </span>
            </form>
        </aside>
    );
}

function Line({ role, text }: { role: "guardian" | "agent"; text: string }) {
    if (role === "guardian") {
        return (
            <p className="max-w-[88%] self-end rounded-[1.2rem] rounded-br-md bg-sun-soft px-4 py-2.5 text-sm leading-relaxed text-ink">
                {text}
            </p>
        );
    }
    return (
        <div className="flex max-w-[92%] items-start gap-2 self-start">
            <Mascot
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="mt-0.5 size-6 shrink-0"
            />
            <p className="sketch-line rounded-[1.2rem] rounded-bl-md bg-card px-4 py-2.5 text-sm leading-relaxed text-ink">
                {text}
            </p>
        </div>
    );
}
