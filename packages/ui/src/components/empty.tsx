import { cn } from "@bramble/ui/lib/utils";
import * as React from "react";

/*
 * Nothing here yet: an icon in a sage well, a title, a line of copy and at
 * most one action.
 */
function Empty({
    icon,
    title,
    action,
    className,
    children,
}: {
    icon?: React.ReactNode;
    title: React.ReactNode;
    action?: React.ReactNode;
    className?: string;
    children?: React.ReactNode;
}) {
    return (
        <div
            data-slot="empty"
            className={cn(
                "flex w-full flex-col items-center gap-3 rounded-2xl border border-dashed border-hairline px-6 py-12 text-center text-balance",
                className,
            )}
        >
            {icon ? (
                <div className="grid size-10 place-items-center rounded-xl bg-sage-soft text-sage-deep [&_svg:not([class*='size-'])]:size-5">
                    {icon}
                </div>
            ) : null}
            <h3>{title}</h3>
            {children ? (
                <p className="max-w-sm text-ink-2">{children}</p>
            ) : null}
            {action ? <div className="mt-2">{action}</div> : null}
        </div>
    );
}

export { Empty };
