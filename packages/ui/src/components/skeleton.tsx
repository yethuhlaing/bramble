import { cn } from "@bramble/ui/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
    return (
        <div
            data-slot="skeleton"
            className={cn("animate-pulse rounded-lg bg-canvas-deep", className)}
            {...props}
        />
    );
}

export { Skeleton };
