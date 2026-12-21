"use client";

import { Button } from "@bramble/ui/components/button";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";

/**
 * The story flow's shared furniture: one frame and one way back. Split out
 * so the Composer, the Intake and the Blueprint are each one file with one
 * screen in it.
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
 * The Blueprint's frame.
 *
 * It is a **container**, not a page: the Blueprint sits in a side pane
 * beside the Conversation on a wide screen and fills a phone on a narrow
 * one, so what it may lay side by side is decided by the width it was
 * given rather than by the viewport's. Everything inside it that splits
 * into columns is keyed on `@…/plan`, which is this.
 *
 * No tail padding, for the same reason the chat has none — its one loud
 * button is pinned to the foot and holds its own space.
 */
export const SHELL_WIDE =
    "@container/plan relative mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-5 pt-8 sm:px-8";

/**
 * The way back: a small plain pill at the top left, above the heading — the
 * first thing in the reading order, the same place on every screen of the
 * flow, and a thumb's reach from the top of a phone.
 */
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
            <Button
                variant="ghost"
                size="sm"
                className="-ml-2 self-start"
                render={<Link href="/home" />}
            >
                <ChevronLeft />
                {label ?? "Home"}
            </Button>
        );
    }
    return (
        <Button
            variant="ghost"
            size="sm"
            className="-ml-2 self-start"
            onClick={onBack}
        >
            <ChevronLeft />
            {label ?? "Back"}
        </Button>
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
        <div className="flex flex-col gap-1.5 py-4 @md:flex-row @md:gap-6">
            <dt className="w-32 shrink-0 text-[12px] leading-4 font-medium tracking-[0.08em] text-ink-3 uppercase @md:pt-1">
                {term}
            </dt>
            <dd className="min-w-0 flex-1">{children}</dd>
            {action ? (
                <div className="shrink-0 self-start">{action}</div>
            ) : null}
        </div>
    );
}
