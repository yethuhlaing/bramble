import { cn } from "@bramble/ui/lib/utils";
import * as React from "react";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
    return (
        <textarea
            data-slot="textarea"
            className={cn(
                "flex field-sizing-content min-h-28 w-full resize-none rounded-2xl border border-hairline bg-paper px-4 py-3 text-[15px] text-ink transition-colors outline-none placeholder:text-ink-3 focus-visible:border-sage focus-visible:ring-2 focus-visible:ring-sage/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-2 aria-invalid:ring-danger/20",
                className,
            )}
            {...props}
        />
    );
}

export { Textarea };
