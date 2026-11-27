"use client";

import { ScenarioCover } from "@bramble/ui/components/brand/scenario-cover";
import type { ResourceLink } from "@bramble/story";
import Link from "next/link";
import { useState } from "react";

import type { ConverseStuck, GalleryScenario } from "@/types/stories";

import { PRIMARY, SHELL, TILE } from "./furniture";

/**
 * What is left of the Composer once the front door became a conversation
 * (E17.1 revised): the one tile the shelf is drawn with, the uncertain
 * hand-over to that shelf, and Crisis Routing. The free-text box and the
 * gallery under it now live in `conversation-step.tsx`.
 */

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
 * A conversation that could not land (E17.2, 17.8): after its budget of
 * questions the best guess still did not clear the threshold, so the shelf
 * takes over — the nearest two offered beside it with a plain "none of
 * these". The nearest is still offered rather than nothing; what was said
 * has already been kept for content ops.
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
    best: ConverseStuck["best"];
    alternatives: ConverseStuck["alternatives"];
    onPickBest: () => void;
    onPickAlternative: (
        alternative: ConverseStuck["alternatives"][number],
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
                    Here is what you told us about {childName}, and the closest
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
                                Say it another way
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
