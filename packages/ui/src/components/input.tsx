import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@bramble/ui/lib/utils";
import * as React from "react";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
    return (
        <InputPrimitive
            type={type}
            data-slot="input"
            className={cn(
                "h-11 w-full min-w-0 rounded-full border border-hairline bg-paper px-4 text-[15px] text-ink transition-colors outline-none placeholder:text-ink-3 focus-visible:border-sage focus-visible:ring-2 focus-visible:ring-sage/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-2 aria-invalid:ring-danger/20",
                className,
            )}
            {...props}
        />
    );
}

export { Input };
