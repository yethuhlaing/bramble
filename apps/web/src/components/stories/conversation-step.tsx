"use client";

import { Button } from "@bramble/ui/components/button";
import { Composer } from "@bramble/ui/components/composer";
import { Message } from "@bramble/ui/components/message";
import { Dot, Tag } from "@bramble/ui/components/tag";
import { ArrowRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";

import type { HomeChild } from "@/types/home";
import type { ChatTurn, GalleryScenario } from "@/types/stories";

import { SHELL_CHAT } from "./furniture";

/**
 * The Conversation (E17.1, revised): the Home, and the front door.
 *
 * A Guardian says what is going on and the product answers — one short
 * question at a time, in its own words — until it knows enough. Then an
 * agent writes the plan from what they said, and they read it on the
 * Blueprint before anything is made. Whether it becomes a Book or a Film is
 * chosen there, not here.
 *
 * **The end of the talking is not sprung on them.** Under the box sits how
 * many more questions there is room for, and a way to stop now and go
 * straight to the plan. Both exist because this screen used to simply
 * vanish — the agent decided it had heard enough, or the turn budget ran
 * out, and the Guardian was somewhere else mid-thought. Nothing takes them
 * off this screen any more: when the plan is drawn it opens beside this one
 * on a wide screen, and on a narrow one it is announced above the box and
 * waits to be tapped.
 *
 * The Child is named **inside** the Composer, once: a chip per Child above
 * the box, the one it is for pressed down. With one Child the chip is shown
 * and is not a question. There is no other place the product asks.
 *
 * The templates are the other door, named plainly rather than hidden: a few
 * suited to the Child's age sit under the box as openers, and the whole
 * catalogue is one tap further. Under ADR 0009 they are only that — a
 * prefilled Brief, not a different kind of book.
 *
 * **The shape is a chat, so it is laid out like one.** The transcript is
 * its own scrolling region between the top of the screen and the composer,
 * it opens at its foot — the latest line, the box under it — and the lines
 * stack up from the bottom, which is what every messaging app on the
 * parent's phone already does. The heading scrolls away with the first
 * lines, so a long conversation has the whole screen.
 *
 * `streamed` is the agent's reply as it is being written. It is shown in
 * the same place the finished line will occupy, so nothing jumps when the
 * turn lands.
 */

export type { ChatTurn };

export function ConversationStep({
    child,
    children,
    onPickChild,
    transcript,
    draft,
    working,
    streamed,
    knows,
    note,
    quick,
    turnsLeft,
    canFinish,
    finishing,
    onFinish,
    planOpen,
    onOpenPlan,
    onDraftChange,
    onSay,
    onTemplates,
    onPickTemplate,
}: {
    /** Who tonight is for. */
    child: HomeChild;
    /** Everyone it could be for: the chips inside the Composer. */
    children: HomeChild[];
    /** Absent once the telling has begun: a thread is its Child's. */
    onPickChild?: (childId: string) => void;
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
    /** Up to three Templates suited to the Child, as openers under the box. */
    quick: GalleryScenario[];
    /**
     * How many more questions there is room for, as the last turn left it.
     * Null before the first answer and once the talking is over.
     */
    turnsLeft?: number | null;
    /** Whether there is enough on the thread to end the talking by hand. */
    canFinish: boolean;
    finishing: boolean;
    /** "That's enough — show me the plan." */
    onFinish: () => void;
    /** A plan exists; on a narrow screen it is one tap away, not on screen. */
    planOpen: boolean;
    onOpenPlan: () => void;
    onDraftChange: (value: string) => void;
    onSay: (text: string) => void;
    /** The whole catalogue, one tap further. */
    onTemplates: () => void;
    onPickTemplate: (item: GalleryScenario) => void;
}) {
    const ready = draft.trim().length >= 2 && !working;
    const opening = transcript.length === 0;
    const childName = child.name;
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
        <div className={SHELL_CHAT}>
            {/* Everything above the composer scrolls here, not the page, so
                the composer keeps the foot of the screen and the transcript
                is opened at its end. */}
            <div
                ref={scrollRef}
                className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
            >
                <header className="pt-6">
                    <h1 className="type-h1">
                        What&rsquo;s going on with {childName}?
                    </h1>
                    <p className="mt-3 max-w-prose text-ink-2">
                        {note ??
                            "Say it the way you would to a friend. We’ll ask a couple of things back, then show you the plan before anything is made — and you choose a book or a film there."}
                    </p>
                </header>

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
                        <Message
                            key={index}
                            role={turn.role}
                            // Only the last line animates in; replaying the
                            // whole transcript on every render would be a
                            // fairground, not a conversation.
                            fresh={index === transcript.length - 1}
                        >
                            {turn.text}
                        </Message>
                    ))}
                    {working ? (
                        <Message role="agent" streaming fresh>
                            {streamed ?? ""}
                        </Message>
                    ) : null}
                </section>
            </div>

            {/* The composer: the last thing on the screen, holding its own
                space under the transcript. */}
            <div className="flex shrink-0 flex-col gap-3 pt-3 pb-5">
                {/* The hand-off, on a screen too narrow to hold both views.
                    The plan is never switched to behind the Guardian's back:
                    it is drawn, they are told, and they go when they like. */}
                {planOpen ? (
                    <button
                        type="button"
                        onClick={onOpenPlan}
                        className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-sage bg-sage-soft px-4 py-3 text-left outline-hidden transition-colors hover:bg-sage-soft/70 focus-visible:ring-2 focus-visible:ring-sage lg:hidden"
                    >
                        <span className="flex flex-col">
                            <span className="type-h3">The plan is ready</span>
                            <span className="type-small text-ink-2">
                                Read it before anything is made.
                            </span>
                        </span>
                        <ArrowRight className="size-5 shrink-0 text-sage-deep" />
                    </button>
                ) : null}

                <Composer
                    value={draft}
                    onChange={onDraftChange}
                    onSubmit={send}
                    autoFocus
                    rows={opening ? 3 : 2}
                    maxLength={600}
                    disabled={working}
                    // Enter sends once the conversation is going: by then
                    // the lines are short answers, not a first telling.
                    submitOnEnter={!opening}
                    submitLabel={opening ? "Tell us" : "Send"}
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
                    chips={
                        opening ? (
                            <ChildChips
                                options={children}
                                pickedId={child.id}
                                onPick={onPickChild}
                            />
                        ) : null
                    }
                    tools={
                        opening ? (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={onTemplates}
                            >
                                All templates
                            </Button>
                        ) : null
                    }
                />

                {opening && quick.length > 0 ? (
                    <QuickStarts items={quick} onPick={onPickTemplate} />
                ) : null}

                <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
                    {knows.length > 0 ? (
                        <>
                            <span className="type-small text-ink-3">
                                So far we&rsquo;ve got
                            </span>
                            {knows.map((item) => (
                                <Tag key={item.label} title={item.value}>
                                    <Dot />
                                    {item.label.toLowerCase()}
                                </Tag>
                            ))}
                        </>
                    ) : (
                        <span className="type-small text-ink-3">
                            {opening
                                ? "Two or three lines is plenty."
                                : "Press Enter to send."}
                        </span>
                    )}

                    {/* How much talking is left, and the way to end it now.
                        The conversation used to end on the agent's word
                        alone — or run out of turns and end anyway — and
                        either way it took the screen with it. Saying how
                        near the end is, and offering it, is what makes the
                        end expected instead of abrupt. */}
                    {canFinish ? (
                        <span className="flex flex-wrap items-center gap-2">
                            {typeof turnsLeft === "number" && turnsLeft > 0 ? (
                                <span className="type-small text-ink-3">
                                    ·{" "}
                                    {turnsLeft === 1
                                        ? "One more question and we'll have it."
                                        : `About ${turnsLeft} more questions, or`}
                                </span>
                            ) : null}
                            <Button
                                variant="link"
                                size="sm"
                                className="-mx-3.5 h-auto py-0.5 text-ink-2"
                                disabled={finishing || working}
                                onClick={onFinish}
                            >
                                {finishing
                                    ? "Drawing up the plan…"
                                    : planOpen
                                      ? "Re-plan from what we have"
                                      : "That's enough — show me the plan"}
                            </Button>
                        </span>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

/**
 * Who tonight is for, named inside the Composer. One chip per Child, the
 * picked one pressed down. With one Child it is a label, not a question;
 * once the telling has begun it is the thread's and stays put.
 */
function ChildChips({
    options,
    pickedId,
    onPick,
}: {
    options: HomeChild[];
    pickedId: string;
    onPick?: (childId: string) => void;
}) {
    const fixed = !onPick || options.length === 1;
    return (
        <div
            role={fixed ? undefined : "radiogroup"}
            aria-label="Who this is for"
            className="flex flex-wrap items-center gap-1.5"
        >
            {options.map((option) => {
                const on = option.id === pickedId;
                if (fixed && !on) return null;
                return (
                    <button
                        key={option.id}
                        type="button"
                        role={fixed ? undefined : "radio"}
                        aria-checked={fixed ? undefined : on}
                        disabled={fixed}
                        onClick={() => onPick?.(option.id)}
                        className="cursor-pointer rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 disabled:cursor-default"
                    >
                        <Tag selected={on}>{option.name}</Tag>
                    </button>
                );
            })}
        </div>
    );
}

/**
 * The Template openers (ADR 0009): a few ready-made starts suited to this
 * Child's age, one tap each. Tapping one opens its prompts in place; the
 * Brief it fills reaches the same Blueprint and the same Book-or-Film
 * choice as a spoken telling.
 */
function QuickStarts({
    items,
    onPick,
}: {
    items: GalleryScenario[];
    onPick: (item: GalleryScenario) => void;
}) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className="type-small text-ink-3">Or start from</span>
            {items.map((item) => (
                <Button
                    key={item.id}
                    variant="outline"
                    size="sm"
                    title={item.blurb}
                    onClick={() => onPick(item)}
                >
                    {item.title}
                </Button>
            ))}
        </div>
    );
}
