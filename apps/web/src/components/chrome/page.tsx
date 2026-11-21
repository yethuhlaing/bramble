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
 * nothing — it only measures.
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
            className={`mx-auto w-full flex-1 px-5 pt-8 pb-16 md:px-7 ${
                width === "prose" ? "max-w-2xl" : "max-w-6xl"
            } ${className ?? ""}`}
        >
            {children}
        </main>
    );
}

/**
 * The heading block at the top of a page: the line in display type, the
 * pencil note under it, and whatever action belongs to the whole page off to
 * the right.
 */
export function PageHeading({
    title,
    note,
    actions,
}: {
    title: React.ReactNode;
    note?: React.ReactNode;
    actions?: React.ReactNode;
}) {
    return (
        <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
            <div className="min-w-0">
                <h1 className="text-3xl leading-[1.1] md:text-4xl">{title}</h1>
                {note ? <p className="hand mt-2 text-xl">{note}</p> : null}
            </div>
            {actions ? (
                <div className="flex shrink-0 items-center gap-2.5">
                    {actions}
                </div>
            ) : null}
        </header>
    );
}
