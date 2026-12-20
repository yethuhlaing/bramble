"use client";

import { ScenarioCover } from "@bramble/ui/components/brand/scenario-cover";
import { Button } from "@bramble/ui/components/button";
import { Card } from "@bramble/ui/components/card";
import { Tag } from "@bramble/ui/components/tag";
import type { ResourceLink } from "@bramble/story";
import Link from "next/link";
import type { GalleryScenario } from "@/types/stories";

import { SHELL } from "./furniture";

/**
 * What is left of the Composer once the front door became a conversation
 * (E17.1 revised) and the catalogue became Templates (ADR 0009): the one
 * tile a Template is drawn with, and Crisis Routing.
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
            className="flex w-full cursor-pointer flex-col gap-3 rounded-2xl border border-hairline bg-paper p-3 text-left outline-hidden transition-colors hover:bg-canvas-deep focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2"
        >
            <ScenarioCover
                category={item.category}
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="aspect-[4/3] h-auto w-full overflow-hidden rounded-xl object-cover"
            />
            <span className="flex flex-col gap-1 px-2 pb-2">
                <span className="type-h3 block">{item.title}</span>
                <span className="type-small text-ink-2">{item.blurb}</span>
                {badge || item.sensitive ? (
                    <span className="mt-2 flex flex-wrap gap-1.5">
                        {badge ? <Tag>{badge}</Tag> : null}
                        {item.sensitive ? <Tag>Gentle topic</Tag> : null}
                    </span>
                ) : null}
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
                <h1 className="type-h1">This is bigger than a story</h1>
                <p className="mt-3 max-w-prose text-ink-2">
                    What you described needs a person, not a book. These are
                    people who can help right now. Nothing you typed has been
                    made into anything.
                </p>
            </header>
            <ul className="flex flex-col gap-4">
                {resources.map((resource) => (
                    <li key={resource.name}>
                        <Card className="gap-1">
                            <p className="type-h3">{resource.name}</p>
                            <p className="text-ink-2">{resource.description}</p>
                            <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-medium">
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
                                        {resource.url.replace(
                                            /^https?:\/\//,
                                            "",
                                        )}
                                    </a>
                                ) : null}
                            </p>
                        </Card>
                    </li>
                ))}
            </ul>
            <Button
                variant="outline"
                className="self-start"
                render={<Link href="/home" />}
            >
                Back to the Home
            </Button>
        </main>
    );
}
