"use client";

import { Mascot } from "@bramble/ui/components/brand/mascot";
import { useEffect, useLayoutEffect, useRef } from "react";

import { SquiggleWord } from "@/components/chrome/page";
import type { ChatTurn, ThreadSummary } from "@/types/stories";

import { BackLink, NOTE_LINK, PRIMARY, SHELL_CHAT } from "./furniture";
import { ThreadList } from "./thread-list";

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
 * On the surface: both sides of this are *reading*, so both sides are set
 * in the same face. Who is speaking is carried by side, by colour and by
 * Pip's face beside our lines — not by switching to a handwriting font for
 * the half of the screen a parent most needs to read.
 *
 * **The shape is a chat, so it is laid out like one.** The transcript is
 * its own scrolling region between the top of the screen and the composer,
 * it opens at its foot — the latest line, the box under it — and the lines
 * stack up from the bottom, which is what every messaging app on the
 * parent's phone already does. It used to be the page that scrolled, from
 * the top: on the fourth turn, at night, and on every reload of a long
 * telling, reaching the question meant scrolling past everything already
 * said. The heading scrolls away with the first lines, so a long
 * conversation has the whole screen. The way back is a plain pill at the
 * top instead of a handwritten note at the foot — see `furniture.tsx`.
 *
 * `streamed` is the agent's reply as it is being written. It is shown in
 * the same bubble the finished line will occupy, so nothing jumps when the
 * turn lands.
 */

export type { ChatTurn };

export function ConversationStep({
    childName,
    ageBand,
    transcript,
    draft,
    working,
    streamed,
    knows,
    note,
    threads = [],
    onBack,
    onDraftChange,
    onSay,
    onTemplates,
    form = "book",
}: {
    childName: string;
    ageBand?: string;
    /** Everything said so far, oldest first. Empty before the first line. */
    transcript: ChatTurn[];
    draft: string;
    working: boolean;
    /** The reply as it arrives, or null when nothing is being written. */
    streamed?: string | null;
    /** What we have understood so far — a quiet reassurance, never a form. */
    knows: { label: string; value: string }[];
    /** A line above the box: why the Guardian is back here. */
    note?: string;
    /** Other tellings to return to. Only offered before this one begins. */
    threads?: ThreadSummary[];
    onBack?: () => void;
    onDraftChange: (value: string) => void;
    onSay: (text: string) => void;
    /**
     * The other door: ready-made stories, no conversation needed. Absent
     * on a Film, which has no Templates and offers none.
     */
    onTemplates?: () => void;
    /** Which door this is: the one line of copy that differs. */
    form?: "book" | "film";
}) {
    const ready = draft.trim().length >= 2 && !working;
    const opening = transcript.length === 0;
    const scrollRef = useRef<HTMLDivElement | null>(null);

    const toFoot = (behavior: ScrollBehavior) => {
        const region = scrollRef.current;
        if (!region) return;
        region.scrollTo({ top: region.scrollHeight, behavior });
    };

    // Open at the foot, before the first paint: a telling picked up again
    // from its address should show its last line, not its first.
    useLayoutEffect(() => {
        toFoot("instant");
    }, []);

    // A new line should bring itself into view: the box is at the bottom
    // and the answer arrives above it, off-screen otherwise.
    useEffect(() => {
        toFoot("smooth");
    }, [transcript.length, working]);

    // The streamed text grows as it is written, so this follows that too —
    // plainly, because smoothing every phrase would lag behind the writing.
    useEffect(() => {
        toFoot("instant");
    }, [streamed]);

    const send = () => {
        if (!ready) return;
        onSay(draft.trim());
    };

    return (
        <main className={SHELL_CHAT}>
            {/* Everything above the composer scrolls here, not the page, so
                the composer keeps the foot of the screen and the transcript
                is opened at its end. */}
            <div
                ref={scrollRef}
                className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
            >
                <div className="flex flex-col gap-5 pt-6">
                    {onBack ? <BackLink onBack={onBack} /> : null}
                    <header>
                        <p className="eyebrow text-coral">Tonight</p>
                        <h1 className="mt-2 text-3xl">
                            What&rsquo;s going on with{" "}
                            <SquiggleWord>{childName}</SquiggleWord>?
                        </h1>
                        <p className="mt-2 max-w-prose text-muted-foreground">
                            {note ??
                                (form === "film"
                                    ? "Say it the way you would to a friend. We’ll ask a couple of things back, then show you the plan — and the film is made from that plan as it stands."
                                    : "Say it the way you would to a friend. We’ll ask a couple of things back, then show you the plan before anything is made.")}
                        </p>
                    </header>
                </div>

                {/* The conversation itself, between the heading and the box.
                `flex-1` with `justify-end` is what stacks the lines up from
                the foot on a short conversation; on a long one the section
                is taller than the region and simply scrolls. */}
                <section
                    aria-live="polite"
                    aria-label="The conversation so far"
                    className="flex flex-1 flex-col justify-end gap-5 py-7"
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
                    {working ? <Answering text={streamed ?? ""} /> : null}
                </section>

                {opening && threads.length > 0 ? (
                    <div className="pb-5">
                        <ThreadList threads={threads} />
                    </div>
                ) : null}
            </div>

            {/* The composer: the last thing on the screen, holding its own
                space under the transcript. */}
            <form
                className="flex shrink-0 flex-col gap-3 pt-3 pb-5"
                onSubmit={(event) => {
                    event.preventDefault();
                    send();
                }}
            >
                {/* The box and its one action are a single piece of paper:
                    the Send button is never a scroll away from the words it
                    sends. */}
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
                    ) : opening && !onTemplates ? (
                        <span className="text-xs text-muted-foreground">
                            Two or three lines is plenty.
                        </span>
                    ) : opening ? (
                        <span className="text-xs text-muted-foreground">
                            Two or three lines is plenty. Or{" "}
                            <button
                                type="button"
                                onClick={onTemplates}
                                className={NOTE_LINK}
                            >
                                pick a ready-made story
                            </button>{" "}
                            and change it to fit.
                        </span>
                    ) : (
                        <span className="text-xs text-muted-foreground">
                            Press Enter to send.
                        </span>
                    )}
                </div>
            </form>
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

/**
 * The agent, mid-sentence.
 *
 * Before any text has arrived this is the three dots it always was; from
 * the first phrase on it is the reply itself, in the bubble that reply will
 * keep. The caret says the sentence is not finished, so a half-written line
 * is never mistaken for a short one.
 */
function Answering({ text }: { text: string }) {
    return (
        <div className="ink-rise flex max-w-[92%] items-start gap-3 self-start">
            <Pip />
            {text.length === 0 ? (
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
            ) : (
                <p className="sketch-line rounded-[1.4rem] rounded-bl-md bg-card px-5 py-3 text-base leading-relaxed text-ink">
                    {text}
                    <span
                        aria-hidden
                        className="ink-breathe ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.15em] bg-ink/60"
                    />
                </p>
            )}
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
