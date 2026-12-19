"use client";

import Link from "next/link";

/**
 * The story flow's shared furniture: one frame, one kind of tile, one loud
 * button, one way back. Split out so the Composer, the Intake and the
 * Blueprint are each one file with one screen in it.
 */

export const SHELL =
    "relative mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 pt-8 pb-32 sm:px-8";

/**
 * The same frame for a screen whose own composer is pinned to the bottom of
 * the viewport: no tail padding, because there is nothing to clear — the
 * composer is the last thing and it holds its own space.
 */
export const SHELL_CHAT =
    "relative mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-5 sm:px-8";

/**
 * The Blueprint's frame: wider than the rest of the flow, because on a
 * large screen the plan and the choices sit side by side. No tail padding
 * for the same reason the chat has none — its one loud button is pinned to
 * the foot and holds its own space.
 */
export const SHELL_WIDE =
    "relative mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-5 pt-8 sm:px-8";

/* A choice is paper laid on the page: the panel's soft lift, rising a touch
   under the hand instead of the old drawn drop-shadow. */
export const TILE =
    "group block w-full cursor-pointer sketch-panel text-left outline-hidden " +
    "transition duration-base ease-gentle hover:-translate-y-1 " +
    "hover:shadow-[0_12px_32px_-16px_color-mix(in_oklab,var(--ink)_28%,transparent)] " +
    "active:translate-y-0 " +
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 " +
    "focus-visible:ring-offset-background";

/* The one loud action on a screen: the orange crayon, solid. */
export const PRIMARY =
    "sketch-btn sketch-btn-solid px-7 py-3.5 text-base outline-hidden " +
    "disabled:pointer-events-none disabled:opacity-60 " +
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/* The quiet pills: outline buttons in the soft sketch system. */
export const QUIET =
    "sketch-btn bg-card px-4 py-2 text-sm outline-hidden " +
    "disabled:pointer-events-none disabled:opacity-50 " +
    "focus-visible:ring-2 focus-visible:ring-ring";

/** A pencil note in the margin that does something. */
export const NOTE_LINK =
    "hand cursor-pointer underline underline-offset-4 decoration-ink/25";

/**
 * The way back.
 *
 * It used to be a handwritten note at the foot of the page, under
 * everything, which was wrong twice. A back control is navigation, not a
 * remark — setting it in the handwriting face made the one element a
 * Guardian looks for when they are lost the hardest one on the screen to
 * find. And putting it last meant scrolling past the whole conversation to
 * reach it.
 *
 * So it is a small plain pill at the **top left**, in the interface face,
 * above the heading: the first thing in the reading order, the same place
 * on every screen of the flow, and a thumb's reach from the top of a phone.
 */
const BACK =
    "group inline-flex items-center gap-1.5 self-start rounded-full " +
    "border border-ink/12 bg-card/70 px-3 py-1.5 " +
    "text-sm font-medium tracking-tight text-muted-foreground " +
    "outline-hidden transition duration-base ease-gentle " +
    "hover:border-ink/25 hover:text-ink " +
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 " +
    "focus-visible:ring-offset-background";

function Arrow() {
    return (
        <svg
            aria-hidden
            viewBox="0 0 16 16"
            fill="none"
            className="size-3.5 transition-transform duration-base ease-gentle group-hover:-translate-x-0.5"
        >
            <path
                d="M10 2.5 4.5 8 10 13.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

export function BackLink({
    onBack,
    label,
}: {
    onBack?: () => void;
    /** What is being gone back to, when it is not simply the Home. */
    label?: string;
}) {
    if (!onBack) {
        return (
            <Link href="/home" className={BACK}>
                <Arrow />
                {label ?? "Home"}
            </Link>
        );
    }
    return (
        <button type="button" onClick={onBack} className={BACK}>
            <Arrow />
            {label ?? "Back"}
        </button>
    );
}

/**
 * One line of the Blueprint's `<dl>`: the term, the thing, and an action.
 *
 * The term sits beside the thing when the `<dl>` is wide enough and above
 * it when it is not. That is decided by the panel's own width, not the
 * viewport's (`@container` on the `<dl>`), because the Blueprint's choices
 * live in a narrow side column on a wide screen, and a term beside a row
 * of pills there would leave the pills no room.
 */
export function Row({
    term,
    action,
    children,
}: {
    term: string;
    action?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-1 px-5 py-4 @md:flex-row @md:gap-6">
            <dt className="text-muted-foreground w-32 shrink-0 text-sm font-semibold uppercase tracking-wide">
                {term}
            </dt>
            <dd className="min-w-0 flex-1">{children}</dd>
            {action ? (
                <div className="shrink-0 self-start">{action}</div>
            ) : null}
        </div>
    );
}
