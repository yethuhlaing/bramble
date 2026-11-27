"use client";

import { useEffect, useRef } from "react";

import { SquiggleWord } from "@/components/chrome/page";

import { BackLink, NOTE_LINK, PRIMARY, SHELL } from "./furniture";

/**
 * The Conversation (E17.1, revised): the front door of the story flow.
 *
 * A Guardian says what is going on and the product answers — one short
 * question at a time, in its own words — until it knows enough. Then an
 * agent writes the plan from what they said, and they read it on the
 * Blueprint before anything is made.
 *
 * The templates are the other door, named plainly rather than hidden: an
 * adult who does not want to talk to anything tonight should not have to
 * discover that they needn't. They are a second way in, not a fallback —
 * the fallback is the `stuck` shelf, which the flow shows, not this screen.
 *
 * ADR 0006 still holds behind both. The Scenario is chosen from the
 * catalogue and the arc is the pinned Skeleton; the agent here only asks,
 * and what it hears is re-validated against the Scenario's authored
 * questions on the server.
 */

export type ChatTurn = { role: "guardian" | "agent"; text: string };

export function ConversationStep({
    childName,
    ageBand,
    transcript,
    draft,
    working,
    outstanding,
    note,
    onBack,
    onDraftChange,
    onSay,
    onTemplates,
}: {
    childName: string;
    ageBand?: string;
    /** Everything said so far, oldest first. Empty before the first line. */
    transcript: ChatTurn[];
    draft: string;
    working: boolean;
    /** Authored questions still unanswered — a quiet hint, never a form. */
    outstanding: { key: string; label: string }[];
    /** A line above the box: why the Guardian is back here. */
    note?: string;
    onBack?: () => void;
    onDraftChange: (value: string) => void;
    onSay: (text: string) => void;
    /** The other door: ready-made stories, no conversation needed. */
    onTemplates: () => void;
}) {
    const ready = draft.trim().length >= 2 && !working;
    const opening = transcript.length === 0;
    const endRef = useRef<HTMLDivElement | null>(null);

    // A new line should bring itself into view: on a phone the box is at the
    // bottom and the answer arrives above it, off-screen otherwise.
    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }, [transcript.length, working]);

    const send = () => {
        if (!ready) return;
        onSay(draft.trim());
    };

    return (
        <main className={SHELL}>
            <header>
                <p className="hand text-coral text-xl">Tonight —</p>
                <h1 className="mt-1 text-3xl">
                    What&rsquo;s going on with{" "}
                    <SquiggleWord>{childName}</SquiggleWord>?
                </h1>
                <p className="mt-2 text-muted-foreground">
                    {note ??
                        "Say it the way you would to a friend. We&rsquo;ll ask a couple of things back, then show you the plan before anything is made."}
                </p>
            </header>

            {opening ? null : (
                <section
                    aria-live="polite"
                    aria-label="The conversation so far"
                    className="flex flex-col gap-4"
                >
                    {transcript.map((turn, index) => (
                        <Bubble key={index} turn={turn} />
                    ))}
                    {working ? <Thinking /> : null}
                    <div ref={endRef} />
                </section>
            )}

            <form
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    send();
                }}
            >
                <textarea
                    value={draft}
                    autoFocus
                    rows={opening ? 3 : 2}
                    maxLength={600}
                    disabled={working}
                    aria-label={
                        opening
                            ? `What is going on with ${childName}`
                            : "Your answer"
                    }
                    placeholder={
                        opening
                            ? "He's frightened of the hand dryer in public toilets and won't go in…"
                            : "Say a bit more…"
                    }
                    onChange={(event) => onDraftChange(event.target.value)}
                    onKeyDown={(event) => {
                        // Enter sends once the conversation is going: by then
                        // the lines are short answers, not a first telling.
                        const bare =
                            event.key === "Enter" &&
                            !event.shiftKey &&
                            !opening;
                        const explicit =
                            event.key === "Enter" &&
                            (event.metaKey || event.ctrlKey);
                        if (bare || explicit) {
                            event.preventDefault();
                            send();
                        }
                    }}
                    className="sketch-line bg-card w-full rounded-2xl px-5 py-4 font-display text-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                />
                <div className="flex flex-wrap items-center gap-4">
                    <button type="submit" disabled={!ready} className={PRIMARY}>
                        {working ? "Thinking…" : opening ? "Tell us" : "Send"}
                    </button>
                    {outstanding.length > 0 && !working ? (
                        <p className="text-sm text-muted-foreground">
                            Still to ask about:{" "}
                            {outstanding
                                .map((item) => plainly(item.label))
                                .join(", ")}
                        </p>
                    ) : null}
                </div>
            </form>

            {opening ? (
                <p className="text-muted-foreground">
                    Or{" "}
                    <button
                        type="button"
                        onClick={onTemplates}
                        className={NOTE_LINK}
                    >
                        pick a ready-made story
                    </button>{" "}
                    and change it to fit.
                </p>
            ) : null}

            <BackLink onBack={onBack} />
        </main>
    );
}

/**
 * One line of the transcript. The Guardian's words are on the card; ours are
 * a pencil note in the margin — the hand, not a chat app's grey bubble.
 */
function Bubble({ turn }: { turn: ChatTurn }) {
    if (turn.role === "guardian") {
        return (
            <p className="sketch-line bg-sun-soft self-end max-w-[85%] rounded-2xl px-5 py-3 font-display text-lg">
                {turn.text}
            </p>
        );
    }
    return (
        <p className="hand max-w-[90%] self-start text-xl leading-snug text-ink">
            {turn.text}
        </p>
    );
}

/** The pause while the agent reads what was just said. */
function Thinking() {
    return (
        <p className="hand flex items-center gap-2 self-start text-xl text-muted-foreground">
            <span className="sr-only">Thinking</span>
            {[0, 1, 2].map((dot) => (
                <span
                    key={dot}
                    aria-hidden
                    className="bg-ink/40 size-2 animate-pulse rounded-full"
                    style={{ animationDelay: `${dot * 160}ms` }}
                />
            ))}
        </p>
    );
}

/**
 * An authored question label is written to be asked ("What is the baby
 * called?"). In a list of what is still outstanding it has to read as a
 * noun, so the question mark and the leading interrogative come off.
 */
function plainly(label: string): string {
    return label
        .replace(/\?+$/, "")
        .replace(
            /^(what|who|when|where|how|which|is|are|does|do|has|have)\b\s*/i,
            "",
        )
        .trim()
        .toLowerCase();
}
