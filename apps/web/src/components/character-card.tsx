import {
    CharacterPortrait,
    portraitTone,
} from "@bramble/ui/components/brand/character-portrait";
import type { Route } from "next";
import Link from "next/link";

import type { HomeChild } from "@/fixtures/home";

/**
 * The character card — one Child, drawn, as a link.
 *
 * The Home and the Library both render it, because these cards are the only
 * Child switcher the product has: a Guardian who learns "Rosa is this face"
 * on the Home should meet the same face above the shelf.
 *
 *   `scene` — a card pinned to the Home's page, portrait beside the name.
 *   `chip`  — a compact row of the same cards, used as the Library's shelf
 *             switcher, where one of them is the shelf you are looking at.
 *
 * Both are drawn objects: ink outline, flat ink shadow, a pencil caption.
 * The earlier version staggered the scene cards up and down the row to make
 * them feel "placed in the room"; the room is gone and the stagger went with
 * it. A parent scanning for a name wants a row, pinned slightly crooked.
 */

export const HOTSPOT =
    "group block rounded-lg outline-hidden transition duration-base ease-gentle " +
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 " +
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
    const portrait = (
        <CharacterPortrait
            tone={portraitTone(child.id)}
            aria-hidden
            role={undefined}
            aria-label={undefined}
            className={
                variant === "scene"
                    ? "ink-rough-soft size-16 shrink-0"
                    : "ink-rough-soft size-11 shrink-0"
            }
        />
    );

    if (variant === "chip") {
        return (
            <Link
                href={href}
                aria-label={ariaLabel}
                aria-current={selected ? "page" : undefined}
                className={`${HOTSPOT} hover:-translate-y-0.5 active:translate-y-0`}
            >
                <span
                    className={`sketch-panel flex items-center gap-3 rounded-full px-4 py-2 ${
                        selected
                            ? "bg-secondary"
                            : "opacity-80 group-hover:opacity-100"
                    }`}
                >
                    {portrait}
                    <span>
                        <span className="font-semibold block text-sm leading-tight">
                            {child.name}
                        </span>
                        <span className="hand block text-base leading-tight">
                            {caption}
                        </span>
                    </span>
                </span>
            </Link>
        );
    }

    return (
        <Link
            href={href}
            aria-label={ariaLabel}
            className={`${HOTSPOT} sketch-pinned hover:-translate-y-1 hover:rotate-0 active:translate-y-0`}
        >
            <div className="sketch-panel flex h-full items-center gap-4 px-4 py-4">
                {portrait}
                <div className="min-w-0">
                    <p className="font-display truncate text-lg leading-tight">
                        {child.name}
                    </p>
                    <p className="hand leading-tight">{caption}</p>
                </div>
            </div>
        </Link>
    );
}
