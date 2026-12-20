import { cn } from "@bramble/ui/lib/utils";

/*
 * A half-circle gauge: hairline track, sage fill, the value in light type
 * at its foot and a caption under each end of the arc.
 */
function StatRing({
    value,
    label,
    captions,
    size = "md",
    className,
}: {
    /** 0–100. */
    value: number;
    /** What the number is: shown as the suffix, e.g. "%". */
    label?: string;
    /** Two short lines at the arc's feet. */
    captions?: [string, string];
    size?: "sm" | "md";
    className?: string;
}) {
    const clamped = Math.max(0, Math.min(100, value));

    return (
        <div
            role="img"
            aria-label={`${clamped}${label ?? ""}`}
            className={cn(
                "flex flex-col items-center",
                size === "md" ? "w-56" : "w-36",
                className,
            )}
        >
            <div className="relative w-full">
                <svg viewBox="0 0 200 110" className="w-full" aria-hidden>
                    <path
                        d="M 14 100 A 86 86 0 0 1 186 100"
                        fill="none"
                        className="stroke-hairline"
                        strokeWidth="10"
                        strokeLinecap="round"
                    />
                    <path
                        d="M 14 100 A 86 86 0 0 1 186 100"
                        fill="none"
                        className="stroke-sage"
                        strokeWidth="10"
                        strokeLinecap="round"
                        pathLength={100}
                        strokeDasharray={`${clamped} 100`}
                    />
                </svg>
                <div
                    className={cn(
                        "absolute inset-x-0 bottom-0 text-center font-light tracking-[-0.025em] text-ink",
                        size === "md"
                            ? "text-[44px] leading-[48px]"
                            : "text-[28px] leading-[32px]",
                    )}
                >
                    {clamped}
                    {label}
                </div>
            </div>
            {captions ? (
                <div className="mt-2 flex w-full justify-between text-[12px] text-ink-3">
                    <span>{captions[0]}</span>
                    <span>{captions[1]}</span>
                </div>
            ) : null}
        </div>
    );
}

export { StatRing };
