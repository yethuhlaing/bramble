import { cn } from "@bramble/ui/lib/utils";
import * as React from "react";

/*
 * A pill tag: an eyebrow label, a child chip, a status. `selected` is the
 * pressed-down chip in a group. A leading <Dot/> carries status colour.
 */
function Tag({
    className,
    selected = false,
    ...props
}: React.ComponentProps<"span"> & { selected?: boolean }) {
    return (
        <span
            data-slot="tag"
            data-selected={selected || undefined}
            className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full border border-hairline bg-paper px-3 text-[12px] font-medium whitespace-nowrap text-ink-2",
                selected && "border-ink bg-ink text-white",
                className,
            )}
            {...props}
        />
    );
}

const DOT_TONES = {
    sage: "bg-sage",
    ink: "bg-ink-3",
    danger: "bg-danger",
    warn: "bg-warn",
} as const;

function Dot({
    tone = "sage",
    className,
}: {
    tone?: keyof typeof DOT_TONES;
    className?: string;
}) {
    return (
        <span
            aria-hidden
            className={cn(
                "inline-block size-1.5 shrink-0 rounded-full",
                DOT_TONES[tone],
                className,
            )}
        />
    );
}

export { Tag, Dot };
