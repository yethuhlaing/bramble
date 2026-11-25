import {
    MoonMark,
    SparkMark,
    StarMark,
} from "@bramble/ui/components/sketch/doodles";
import type * as React from "react";

/**
 * One container for every page inside the workbench.
 *
 * Pages used to each pick their own `mx-auto max-w-*`, which is how a product
 * ends up with five different margins. There is one here, and it is wide:
 * `6xl`, because the screens that matter are a shelf of books and a list of
 * stories, and both want room. A page that genuinely reads better narrow
 * (the account) passes `width="prose"`.
 *
 * The shell above supplies the background and the chrome, so this draws
 * almost nothing — it measures, and (unless a page opts out) it scatters the
 * landing page's floating crayon marks in the margins, so the workbench and
 * the sales pitch are visibly the same sketchbook.
 */
export function PageShell({
    children,
    width = "wide",
    doodles = false,
    className,
}: {
    children: React.ReactNode;
    width?: "wide" | "prose";
    /** The floating crayon marks in the margins. A busy working surface
     *  (the story builder) can turn them off. */
    doodles?: boolean;
    className?: string;
}) {
    return (
        <main
            className={`relative mx-auto w-full flex-1 overflow-x-clip px-5 pt-8 pb-16 md:px-7 ${
                width === "prose" ? "max-w-2xl" : "max-w-6xl"
            } ${className ?? ""}`}
        >
            {doodles ? <PageDoodles /> : null}
            <div className="relative">{children}</div>
        </main>
    );
}

/**
 * The margins of the page, drawn on: the same floating star, spark and moon
 * the hero uses, in the crayon brights, kept near the edges so they never
 * sit under the work.
 */
export function PageDoodles() {
    return (
        <div aria-hidden className="pointer-events-none absolute inset-0">
            <StarMark className="text-sun ink-rough-soft absolute top-6 right-[2%] hidden size-8 rotate-12 md:block" />
            <SparkMark className="text-sky ink-rough-soft absolute top-40 left-[-1%] hidden size-7 -rotate-6 xl:block" />
            <MoonMark className="text-sage ink-rough-soft absolute right-[1%] bottom-24 hidden size-7 -rotate-12 xl:block" />
        </div>
    );
}

/**
 * The hero's hand-drawn coral squiggle, extracted so every room can underline
 * one phrase the way the landing page underlines "storybook".
 */
export function SquiggleUnderline({ className }: { className?: string }) {
    return (
        <svg
            aria-hidden
            viewBox="0 0 220 22"
            fill="none"
            className={className}
            preserveAspectRatio="none"
        >
            <path
                d="M4 14 C 30 4, 52 18, 78 11 S 128 4, 152 12 S 198 16, 216 8"
                stroke="currentColor"
                strokeWidth="7"
                strokeLinecap="round"
            />
        </svg>
    );
}

/** A phrase with the coral squiggle drawn under it. One per heading, at most. */
export function SquiggleWord({
    children,
    className,
}: {
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <span className={`relative inline-block ${className ?? ""}`}>
            {children}
            <SquiggleUnderline className="text-coral ink-rough-soft absolute -bottom-[0.18em] left-0 h-[0.2em] w-full" />
        </span>
    );
}

/**
 * A phrase sitting on the hero's sun highlighter swipe: the loudest drawn
 * moment the brand has. Spend it on one phrase per page.
 */
export function SunSwipe({ children }: { children: React.ReactNode }) {
    return (
        <span className="relative inline-block whitespace-nowrap">
            <span
                aria-hidden
                className="bg-sun/45 absolute inset-x-[-0.15em] top-[14%] bottom-[6%] -rotate-1 rounded-[0.3em]"
            />
            <span className="text-coral relative italic">{children}</span>
        </span>
    );
}

/**
 * The heading block at the top of a page, in the landing page's voice: the
 * pencil kicker in coral above, the line in display type, the pencil note
 * under it, and whatever action belongs to the whole page off to the right.
 */
export function PageHeading({
    kicker,
    title,
    note,
    actions,
}: {
    /** The hand-written coral line above the title — the hero's opener. */
    kicker?: React.ReactNode;
    title: React.ReactNode;
    note?: React.ReactNode;
    actions?: React.ReactNode;
}) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
            <div className="min-w-0">
                {kicker ? (
                    <p className="text-coral text-sm font-semibold">
                        {kicker}
                    </p>
                ) : null}
                <h1
                    className={`text-3xl leading-[1.1] md:text-4xl ${kicker ? "mt-2" : ""}`}
                >
                    {title}
                </h1>
                {note ? (
                    <p className="text-muted-foreground mt-2 text-base">
                        {note}
                    </p>
                ) : null}
            </div>
            {actions ? (
                <div className="flex shrink-0 items-center gap-2.5">
                    {actions}
                </div>
            ) : null}
        </header>
    );
}

/**
 * A section heading in the landing page's register: a hand-written coral
 * kicker, a display-type line, a quiet rule carrying the eye to the page
 * action. Replaces the old uppercase notebook label.
 */
export function SectionHeading({
    kicker,
    title,
    action,
}: {
    kicker?: React.ReactNode;
    title: React.ReactNode;
    action?: React.ReactNode;
}) {
    return (
        <div className="mb-5">
            {kicker ? (
                <p className="text-muted-foreground text-sm">{kicker}</p>
            ) : null}
            <div className="flex items-baseline gap-4">
                <h2 className="text-2xl md:text-3xl">{title}</h2>
                <hr className="sketch-rule flex-1" />
                {action}
            </div>
        </div>
    );
}
