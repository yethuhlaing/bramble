"use client";

import Link from "next/link";

/**
 * The story flow's shared furniture: one frame, one kind of tile, one loud
 * button, one way back. Split out so the Composer, the Intake and the
 * Blueprint are each one file with one screen in it.
 */

export const SHELL =
    "relative mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 pt-8 pb-32 sm:px-8";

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

/** The way back, bottom-left and thumb-reachable on a phone — a pencil
 *  note in the margin, not a button. */
export function BackLink({ onBack }: { onBack?: () => void }) {
    if (!onBack) {
        return (
            <Link href="/home" className={NOTE_LINK}>
                Back to the Home
            </Link>
        );
    }
    return (
        <button
            type="button"
            onClick={onBack}
            className={`${NOTE_LINK} self-start`}
        >
            Back
        </button>
    );
}
