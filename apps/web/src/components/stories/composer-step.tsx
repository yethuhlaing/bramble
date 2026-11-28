"use client";

import { ScenarioCover } from "@bramble/ui/components/brand/scenario-cover";
import type { ResourceLink } from "@bramble/story";
import Link from "next/link";
import type { GalleryScenario } from "@/types/stories";

import { PRIMARY, SHELL, TILE } from "./furniture";

/**
 * What is left of the Composer once the front door became a conversation
 * (E17.1 revised) and the catalogue became Templates (ADR 0009): the one
 * tile a Template is drawn with, and Crisis Routing.
 *
 * The uncertain hand-over to the shelf used to live here too. It is gone
 * with the thing it handed over to — a conversation no longer has to land on
 * a catalogue Scenario, so there is no longer such a thing as failing to.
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
