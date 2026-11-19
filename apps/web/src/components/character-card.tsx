import {
    CharacterPortrait,
    portraitTone,
} from "@cartoon/ui/components/brand/character-portrait";
import Link from "next/link";
import type { Route } from "next";

import type { HomeChild } from "@/fixtures/home";

/**
 * The character card — one Child, drawn, as a link.
 *
 * It started life inside the Home scene (W3), where a Child is a card placed
 * in the room. The Library (W6) needs the *same* object to switch shelves
 * with, because the Home's cards are the only Child switcher this product
 * has: a Guardian who learns "Rosa is this face" on the Home should find that
 * same face on the shelf. So the card lives here, and both screens render it.
 *
 *   `scene` — the Home's placed card: lifted, tilted, portrait above the name.
 *   `chip`  — a compact row of the same cards, used as the Library's shelf
 *             switcher, where one of them is the shelf you are looking at.
 */

/**
 * How far each scene card is lifted off the row, so two Children read as
 * placed in the scene rather than listed. Applied as a margin, not a
 * transform, so the hover and press transforms compose with it.
 */
const LIFTS = ["-2.5rem", "1.5rem", "-1rem", "2rem"] as const;
const TILTS = ["-3deg", "2.5deg", "1.5deg", "-2deg"] as const;

export const HOTSPOT =
    "group block rounded-3xl outline-hidden transition duration-base ease-gentle " +
    "focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-4 " +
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
    index = 0,
    variant = "scene",
    selected = false,
}: {
    child: HomeChild;
    href: Route;
    /** The line under the name — usually the Book count. */
    caption: string;
    ariaLabel: string;
    /** Position in the row; picks the scene card's lift and tilt. */
    index?: number;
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
                    ? "size-16 shrink-0 md:size-28"
                    : "size-11 shrink-0"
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
                    className={`flex items-center gap-3 rounded-3xl border-2 border-ink px-4 py-2 shadow-[0_4px_0_0_var(--ink)] ${
                        selected
                            ? "bg-secondary"
                            : "bg-paper opacity-80 group-hover:opacity-100"
                    }`}
                >
                    {portrait}
                    <span>
                        <span className="block font-display text-lg leading-tight">
                            {child.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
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
            className={`${HOTSPOT} md:mt-[var(--lift)] md:rotate-[var(--tilt)] hover:-translate-y-1 hover:scale-[1.03] active:scale-[0.98] active:translate-y-0`}
            style={
                {
                    "--lift": LIFTS[index % LIFTS.length],
                    "--tilt": TILTS[index % TILTS.length],
                } as React.CSSProperties
            }
        >
            <div className="flex items-center gap-4 rounded-3xl border-2 border-ink bg-paper px-5 py-4 shadow-[0_6px_0_0_var(--ink)] md:w-48 md:flex-col md:gap-2 md:px-4 md:py-5">
                {portrait}
                <div className="md:text-center">
                    <p className="font-display text-xl leading-tight">
                        {child.name}
                    </p>
                    <p className="text-sm text-muted-foreground">{caption}</p>
                </div>
            </div>
        </Link>
    );
}
