import {
    CharacterPortrait,
    portraitTone,
} from "@bramble/ui/components/brand/character-portrait";
import { Button } from "@bramble/ui/components/button";
import { Card } from "@bramble/ui/components/card";
import type { Route } from "next";
import Link from "next/link";

import type { HomeChild } from "@/types/home";

/**
 * The character card — one Child, drawn, as a link.
 *
 * The Kids page and the Library both render it, because these cards are the
 * only Child switcher the product has: a Guardian who learns "Rosa is this
 * face" on one should meet the same face above the shelf.
 *
 *   `scene` — a card in the Kids grid, portrait beside the name.
 *   `chip`  — a compact row of the same cards, used as the Library's shelf
 *             switcher, where one of them is the shelf you are looking at.
 */

export const HOTSPOT =
    "group block rounded-xl outline-hidden " +
    "focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 " +
    "focus-visible:ring-offset-background";

export function bookCountLabel(count: number): string {
    if (count === 0) return "No books yet";
    return `${count} ${count === 1 ? "book" : "books"}`;
}

export function CharacterCard({
    child,
    href,
    caption,
    ariaLabel,
    variant = "scene",
    selected = false,
}: {
    child: HomeChild;
    href: Route;
    /** The line under the name — usually the Book count. */
    caption: string;
    ariaLabel: string;
    variant?: "scene" | "chip";
    /** `chip` only: this is the shelf currently on screen. */
    selected?: boolean;
}) {
    const tone = portraitTone(child.id);

    if (variant === "chip") {
        return (
            <Link
                href={href}
                aria-label={ariaLabel}
                aria-current={selected ? "page" : undefined}
                className={`${HOTSPOT} rounded-full`}
            >
                <span
                    className={`flex h-10 items-center gap-2 rounded-full border px-1.5 pr-4 text-[13px] font-medium transition-colors ${
                        selected
                            ? "border-ink bg-ink text-white"
                            : "border-hairline bg-paper text-ink-2 hover:bg-canvas-deep"
                    }`}
                >
                    <CharacterPortrait
                        tone={tone}
                        aria-hidden
                        role={undefined}
                        aria-label={undefined}
                        className="size-7 shrink-0"
                    />
                    {child.name}
                </span>
            </Link>
        );
    }

    return (
        <Card className="flex-row items-center gap-4">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-sage-soft">
                <CharacterPortrait
                    tone={tone}
                    aria-hidden
                    role={undefined}
                    aria-label={undefined}
                    className="size-12"
                />
            </span>
            <div className="min-w-0 flex-1">
                <h3 className="type-h3 truncate">{child.name}</h3>
                <p className="type-small text-ink-3">{caption}</p>
            </div>
            <Button
                variant="ghost"
                size="sm"
                aria-label={ariaLabel}
                render={<Link href={href} />}
            >
                Edit
            </Button>
        </Card>
    );
}
