"use client";

import { ScenarioCover } from "@bramble/ui/components/brand/scenario-cover";
import type { ResourceLink } from "@bramble/story";
import Link from "next/link";
import { useState } from "react";

import { SquiggleWord } from "@/components/chrome/page";
import type { ComposeMapped, GalleryScenario } from "@/fixtures/stories";

import { BackLink, PRIMARY, SHELL, TILE } from "./furniture";

/**
 * The Composer (E17.1): the front door of the story flow. One free-text
 * entry — what is going on, in the Guardian's own words — with the catalogue
 * beneath it as examples of what the box accepts, not as a required choice.
 * Typing and tapping a cover enter the same path; the cover just skips the
 * Mapping.
 *
 * ADR 0006: nothing typed here becomes a story on its own. It is mapped to
 * an authored Scenario, and the Guardian sees that choice on the Blueprint
 * before anything is made.
 */
export function ComposerStep({
    childName,
    ageBand,
    situation,
    scenarios,
    isFixture,
    working,
    note,
    onBack,
    onSituationChange,
    onCompose,
    onPick,
}: {
    childName: string;
    ageBand?: string;
    situation: string;
    scenarios: GalleryScenario[];
    isFixture: boolean;
    working: boolean;
    /** A line to show above the box: why the Guardian is back here. */
    note?: string;
    onBack?: () => void;
    onSituationChange: (value: string) => void;
    onCompose: (situation: string) => void;
    onPick: (scenario: GalleryScenario) => void;
}) {
    // A Scenario authored for other Age Bands is not for this Child, so it is
    // not on the shelf at all — filtering beats explaining.
    const shelf = ageBand
        ? scenarios.filter((item) => item.ageBands.includes(ageBand))
        : scenarios;
    const visible = shelf.length > 0 ? shelf : scenarios;
    const ready = situation.trim().length >= 3 && !working && !isFixture;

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
                        "Say it the way you would to a friend. We match it to one of our stories and show you the plan first."}
                </p>
            </header>

            <form
                className="flex flex-col gap-4"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (ready) onCompose(situation.trim());
                }}
            >
                <textarea
                    value={situation}
                    autoFocus
                    rows={3}
                    maxLength={600}
                    aria-label={`What is going on with ${childName}`}
                    placeholder="He's frightened of the hand dryer in public toilets and won't go in…"
                    onChange={(event) => onSituationChange(event.target.value)}
                    onKeyDown={(event) => {
                        if (
                            event.key === "Enter" &&
                            (event.metaKey || event.ctrlKey)
                        ) {
                            event.preventDefault();
                            if (ready) onCompose(situation.trim());
                        }
                    }}
                    className="sketch-line bg-card w-full rounded-2xl px-5 py-4 font-display text-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex flex-wrap items-center gap-4">
                    <button
                        type="submit"
                        disabled={!ready}
                        className={`${PRIMARY} self-start`}
                    >
                        {working ? "Reading it…" : "Find the story"}
                    </button>
                    {isFixture ? (
                        <p className="text-muted-foreground text-sm">
                            Showing example covers: pick one below.
                        </p>
                    ) : null}
                </div>
            </form>

            <section className="flex flex-col gap-4">
                <p className="text-muted-foreground">
                    Or pick a cover — these are the kinds of thing we can help
                    with.
                </p>
                {visible.length === 0 ? (
                    <p className="text-muted-foreground">
                        The shelf is still being painted. Come back soon.
                    </p>
                ) : (
                    <ul className="grid gap-5 sm:grid-cols-2">
                        {visible.map((item) => (
                            <li key={item.id}>
                                <ScenarioTile
                                    item={item}
                                    onPick={() => onPick(item)}
                                />
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            <BackLink onBack={onBack} />
        </main>
    );
}

export function ScenarioTile({
    item,
    badge,
    onPick,
}: {
    item: GalleryScenario;
    badge?: string;
    onPick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onPick}
            className={`${TILE} overflow-hidden`}
        >
            <ScenarioCover
                category={item.category}
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="h-auto w-full border-b border-rule"
            />
            <span className="flex flex-col gap-1 px-5 py-4">
                <span className="font-display text-xl leading-tight">
                    {item.title}
                </span>
                <span className="text-sm text-muted-foreground">
                    {item.blurb}
                </span>
                <span className="mt-1 flex flex-wrap gap-2">
                    {badge ? (
                        <span className="sketch-line bg-sage-soft text-ink w-fit rounded-full px-3 py-0.5 text-xs font-semibold">
                            {badge}
                        </span>
                    ) : null}
                    {item.sensitive ? (
                        <span className="sketch-line bg-sun-soft text-ink w-fit rounded-full px-3 py-0.5 text-xs font-semibold">
                            Gentle topic
                        </span>
                    ) : null}
                </span>
            </span>
        </button>
    );
}

/**
 * An uncertain Mapping (E17.2): the Composer's best guess did not clear the
 * threshold, so the nearest two are offered beside it with a plain "none of
 * these". The nearest is still offered rather than nothing (17.8); what was
 * typed has already been kept for content ops.
 */
export function ChooseStep({
    childName,
    situation,
    best,
    alternatives,
    onPickBest,
    onPickAlternative,
    onNone,
}: {
    childName: string;
    situation: string;
    best: ComposeMapped["scenario"];
    alternatives: ComposeMapped["alternatives"];
    onPickBest: () => void;
    onPickAlternative: (
        alternative: ComposeMapped["alternatives"][number],
    ) => void;
    onNone: () => void;
}) {
    const [open, setOpen] = useState(false);
    return (
        <main className={SHELL}>
            <header>
                <p className="hand text-coral text-xl">Nearly —</p>
                <h1 className="mt-1 text-3xl">
                    We&rsquo;re not sure which story this is
                </h1>
                <p className="mt-2 text-muted-foreground">
                    Here is what you wrote about {childName}, and the closest
                    stories we have. Pick one, or tell us none of them fit.
                </p>
            </header>
            <blockquote className="sketch-line bg-sun-soft rounded-2xl px-5 py-4 font-display text-lg">
                {situation}
            </blockquote>
            <ul className="grid gap-5 sm:grid-cols-2">
                <li>
                    <ScenarioTile
                        item={best}
                        badge="Closest match"
                        onPick={onPickBest}
                    />
                </li>
                {alternatives.map((alternative) => (
                    <li key={alternative.id}>
                        <ScenarioTile
                            item={alternative}
                            onPick={() => onPickAlternative(alternative)}
                        />
                    </li>
                ))}
            </ul>
            <div className="flex flex-col gap-3">
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="hand self-start cursor-pointer underline underline-offset-4 decoration-ink/25"
                >
                    None of these
                </button>
                {open ? (
                    <div className="sketch-line bg-card rounded-2xl px-5 py-4">
                        <p className="text-base">
                            Thank you — we&rsquo;ve kept what you wrote so we
                            can make a story for it. Until then, the closest one
                            above is a complete short book, if it helps tonight.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-4">
                            <button
                                type="button"
                                onClick={onPickBest}
                                className={PRIMARY}
                            >
                                Try the closest one
                            </button>
                            <button
                                type="button"
                                onClick={onNone}
                                className="hand cursor-pointer underline underline-offset-4 decoration-ink/25"
                            >
                                Try other words
                            </button>
                        </div>
                    </div>
                ) : null}
            </div>
        </main>
    );
}

/**
 * Crisis Routing (17.3, 18.7): what was typed signals something a story must
 * not try to carry. No Scenario, no Skeleton, no soft landing — real people
 * who can help, and the way back.
 */
export function RoutedStep({
    resources,
}: {
    resources: readonly ResourceLink[];
}) {
    return (
        <main className={SHELL}>
            <header>
                <p className="hand text-coral text-xl">Please read this —</p>
                <h1 className="mt-1 text-3xl">This is bigger than a story</h1>
                <p className="mt-2 text-base">
                    What you described needs a person, not a book. These are
                    people who can help right now. Nothing you typed has been
                    made into anything.
                </p>
            </header>
            <ul className="flex flex-col gap-4">
                {resources.map((resource) => (
                    <li
                        key={resource.name}
                        className="sketch-line bg-card rounded-2xl px-5 py-4"
                    >
                        <p className="font-display text-xl">{resource.name}</p>
                        <p className="text-muted-foreground mt-1">
                            {resource.description}
                        </p>
                        <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-semibold">
                            {resource.phone ? (
                                <a href={`tel:${resource.phone}`}>
                                    Call {resource.phone}
                                </a>
                            ) : null}
                            {resource.url ? (
                                <a
                                    href={resource.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="underline underline-offset-4"
                                >
                                    {resource.url.replace(/^https?:\/\//, "")}
                                </a>
                            ) : null}
                        </p>
                    </li>
                ))}
            </ul>
            <Link
                href="/home"
                className="hand underline underline-offset-4 decoration-ink/25"
            >
                Back to the Home
            </Link>
        </main>
    );
}
