import { LabelText } from "@bramble/ui/components/label-text";
import type * as React from "react";

/**
 * One container for every page inside the workbench.
 *
 * Pages used to each pick their own `mx-auto max-w-*`, which is how a product
 * ends up with five different margins. There is one here, and it is wide:
 * `6xl`, because the screens that matter are a shelf of books and a list of
 * stories, and both want room. A page that genuinely reads better narrow
 * (the account) passes `width="prose"`.
 */
export function PageShell({
    children,
    width = "wide",
    className,
}: {
    children: React.ReactNode;
    width?: "wide" | "prose";
    className?: string;
}) {
    return (
        <main
            className={`relative mx-auto w-full flex-1 px-5 pt-8 pb-16 md:px-8 ${
                width === "prose" ? "max-w-2xl" : "max-w-6xl"
            } ${className ?? ""}`}
        >
            {children}
        </main>
    );
}

/**
 * The heading block at the top of a page: a label above, the title in light
 * type, a note under it, and whatever action belongs to the whole page off
 * to the right.
 */
export function PageHeading({
    kicker,
    title,
    note,
    actions,
}: {
    kicker?: React.ReactNode;
    title: React.ReactNode;
    note?: React.ReactNode;
    actions?: React.ReactNode;
}) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-4 pb-8">
            <div className="min-w-0">
                {kicker ? <LabelText>{kicker}</LabelText> : null}
                <h1
                    className={`text-[34px] leading-[38px] tracking-[-0.025em] md:text-[44px] md:leading-[48px] ${kicker ? "mt-3" : ""}`}
                >
                    {title}
                </h1>
                {note ? (
                    <p className="mt-3 max-w-prose text-ink-2">{note}</p>
                ) : null}
            </div>
            {actions ? (
                <div className="flex shrink-0 items-center gap-2">
                    {actions}
                </div>
            ) : null}
        </header>
    );
}

/** A section heading: the title, a hairline rule carrying the eye to the action. */
export function SectionHeading({
    title,
    action,
}: {
    title: React.ReactNode;
    action?: React.ReactNode;
    /** @deprecated Rebrand shim: ignored. Removed once callers migrate. */
    kicker?: React.ReactNode;
}) {
    return (
        <div className="mb-5 flex items-baseline gap-4">
            <h2 className="text-[28px] leading-[34px]">{title}</h2>
            <hr className="flex-1 border-hairline" />
            {action}
        </div>
    );
}

/** @deprecated Rebrand shim: a plain span. Removed once the flow files migrate. */
export function SquiggleWord({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
