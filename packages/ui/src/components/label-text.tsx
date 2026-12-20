import { cn } from "@bramble/ui/lib/utils";
import * as React from "react";

/** The small uppercase line above a title: an eyebrow, a term, a table head. */
function LabelText({ className, ...props }: React.ComponentProps<"p">) {
    return (
        <p
            data-slot="label-text"
            className={cn(
                "text-[12px] leading-4 font-medium tracking-[0.08em] text-ink-3 uppercase",
                className,
            )}
            {...props}
        />
    );
}

export { LabelText };
