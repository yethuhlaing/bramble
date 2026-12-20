import { cn } from "@bramble/ui/lib/utils";
import * as React from "react";

/*
 * The mark: three rounded leaves 120° apart around a centre point, a bramble
 * sprig seen from above. One leaf path, rotated twice; no strokes, so it
 * holds at favicon size. Reads as a clover at 16px, as leaves at 40px.
 *
 * Also exported as `apps/web/public/mark.svg` — keep the path in step.
 */
const LEAF = "M13 10.8 C 12.4 6.6 14.6 3 19.2 3 C 19.2 7.8 16.9 10.8 13 10.8 Z";

function BrambleMark({
    className,
    ...props
}: React.ComponentProps<"svg">) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden
            className={cn("size-5 shrink-0", className)}
            {...props}
        >
            <path d={LEAF} />
            <path d={LEAF} transform="rotate(120 12 12)" />
            <path d={LEAF} transform="rotate(240 12 12)" />
        </svg>
    );
}

/** Mark 20px + 8px gap + "Bramble" in Geist 500. */
function BrambleLogo({ className }: { className?: string }) {
    return (
        <span
            className={cn(
                "inline-flex items-center gap-2 text-ink",
                className,
            )}
        >
            <BrambleMark />
            <span className="text-[18px] leading-none font-medium tracking-[-0.02em]">
                Bramble
            </span>
        </span>
    );
}

export { BrambleMark, BrambleLogo, LEAF };
