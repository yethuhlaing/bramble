"use client";

import { Mascot } from "@bramble/ui/components/brand/mascot";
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
 * discover that they needn't. They are a second way in, and under ADR 0009
 * they are only that — a prefilled Brief, not a different kind of book.
 *
 * What the agent is listening for changed with them. It used to be matching
 * what a parent said against the Scenario catalogue and then asking that
 * Scenario's authored questions; now it asks whatever it most needs to know
 * about this child's week, and what it learns is shown back as plain notes.
 * Hence `knows` rather than the old `outstanding`: there is no fixed list of
 * questions left to be partway through.
 *
 * On the surface: both sides of this are *reading*, so both sides are set
 * in the same face. Who is speaking is carried by side, by colour and by
 * Pip's face beside our lines — not by switching to a handwriting font for
 * the half of the screen a parent most needs to read.
 */

export type ChatTurn = { role: "guardian" | "agent"; text: string };

export function ConversationStep({
    childName,
    ageBand,
    transcript,
    draft,
    working,
    knows,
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
    /** What we have understood so far — a quiet reassurance, never a form. */
    knows: { label: string; value: string }[];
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
                <p className="eyebrow text-coral">Tonight</p>
                <h1 className="mt-2 text-3xl">
                    What&rsquo;s going on with{" "}
                    <SquiggleWord>{childName}</SquiggleWord>?
                </h1>
                <p className="mt-2 max-w-prose text-muted-foreground">
                    {note ??
                        "Say it the way you would to a friend. We’ll ask a couple of things back, then show you the plan before anything is made."}
                </p>
            </header>

            {opening ? null : (
                <section
                    aria-live="polite"
                    aria-label="The conversation so far"
                    className="flex flex-col gap-5"
                >
                    {transcript.map((turn, index) => (
                        <Bubble
                            key={index}
                            turn={turn}
                            // Only the last line animates in; replaying the
                            // whole transcript on every render would be a
                            // fairground, not a conversation.
                            fresh={index === transcript.length - 1}
                        />
                    ))}
                    {working ? <Thinking /> : null}
                    <div ref={endRef} />
                </section>
            )}

            <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    send();
                }}
            >
                {/* The box and its one action are a single piece of paper:
                    on a phone the Send button is never a scroll away from
                    the words it sends. */}
                <div className="sketch-panel flex flex-col gap-3 p-3 transition duration-base ease-gentle focus-within:ring-2 focus-within:ring-ring/60 sm:flex-row sm:items-end">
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
                            // Enter sends once the conversation is going: by
                            // then the lines are short answers, not a first
                            // telling.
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
                        className="w-full flex-1 resize-none bg-transparent px-3 py-2 text-base leading-relaxed outline-hidden placeholder:text-muted-foreground/70 disabled:opacity-60"
                    />
                    <button
                        type="submit"
                        disabled={!ready}
                        className={`${PRIMARY} shrink-0`}
                    >
                        {working ? "Thinking…" : opening ? "Tell us" : "Send"}
                    </button>
                </div>

                <div className="flex min-h-6 flex-wrap items-center gap-2">
                    {knows.length > 0 ? (
                        <>
                            <span className="text-xs text-muted-foreground">
                                So far we&rsquo;ve got
                            </span>
                            {knows.map((item) => (
                                <span
                                    key={item.label}
                                    title={item.value}
                                    className="ink-pop rounded-full bg-sage-soft px-3 py-1 text-xs font-semibold text-ink"
                                >
                                    {item.label.toLowerCase()}
                                </span>
                            ))}
                        </>
                    ) : (
                        <span className="text-xs text-muted-foreground">
                            {opening
                                ? "Two or three lines is plenty."
                                : "Press Enter to send."}
                        </span>
                    )}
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
 * One line of the transcript. The Guardian's words are a warm pill on the
 * right; ours are paper on the left with Pip beside them. Same typeface on
 * both sides — the side and the colour say who is speaking.
 */
function Bubble({ turn, fresh }: { turn: ChatTurn; fresh: boolean }) {
    const rise = fresh ? "ink-rise" : "";

    if (turn.role === "guardian") {
        return (
            <p
                className={`${rise} max-w-[85%] self-end rounded-[1.4rem] rounded-br-md bg-sun-soft px-5 py-3 text-base leading-relaxed text-ink`}
            >
                {turn.text}
            </p>
        );
    }
    return (
        <div
            className={`${rise} flex max-w-[92%] items-start gap-3 self-start`}
        >
            <Pip />
            <p className="sketch-line rounded-[1.4rem] rounded-bl-md bg-card px-5 py-3 text-base leading-relaxed text-ink">
                {turn.text}
            </p>
        </div>
    );
}

/** The pause while the agent reads what was just said. */
function Thinking() {
    return (
        <div className="ink-rise flex items-center gap-3 self-start">
            <Pip />
            <p className="sketch-line flex items-center gap-1.5 rounded-[1.4rem] rounded-bl-md bg-card px-5 py-4">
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
        </div>
    );
}

/** Whose line this is, in one small face. */
function Pip() {
    return (
        <Mascot
            aria-hidden
            role={undefined}
            aria-label={undefined}
            className="mt-0.5 size-8 shrink-0"
        />
    );
}
