import { cn } from "@bramble/ui/lib/utils";
import * as React from "react";

/*
 * A card is paper laid on the page: a hairline edge and no shadow at rest.
 * `tone` swaps the fill — canvas for a quiet panel, sage for the one
 * highlight on a page, dark for a band.
 */
const TONES = {
    paper: "border-hairline bg-paper",
    canvas: "border-transparent bg-canvas-deep",
    sage: "border-transparent bg-sage-soft",
    dark: "border-transparent bg-ink text-white",
} as const;

function Card({
    className,
    tone = "paper",
    ...props
}: React.ComponentProps<"div"> & { tone?: keyof typeof TONES }) {
    return (
        <div
            data-slot="card"
            className={cn(
                "flex flex-col gap-4 rounded-2xl border p-5 md:p-6",
                TONES[tone],
                className,
            )}
            {...props}
        />
    );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="card-header"
            className={cn("flex flex-col gap-1", className)}
            {...props}
        />
    );
}

function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
    return (
        <h3
            data-slot="card-title"
            className={cn("text-[18px] leading-[26px]", className)}
            {...props}
        />
    );
}

function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
    return (
        <p
            data-slot="card-description"
            className={cn("text-ink-2", className)}
            {...props}
        />
    );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
    return <div data-slot="card-content" className={className} {...props} />;
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="card-footer"
            className={cn(
                "flex items-center gap-2 border-t border-hairline-2 pt-4",
                className,
            )}
            {...props}
        />
    );
}

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent };
