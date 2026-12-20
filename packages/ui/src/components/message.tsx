import { BrambleMark } from "@bramble/ui/components/brand/logo";
import { cn } from "@bramble/ui/lib/utils";
import * as React from "react";

/*
 * One line of a conversation. Ours: the mark at the top-left and the words
 * beside it, no bubble. Theirs: a quiet pill on the right. The side and the
 * fill say who is speaking; both sides are set in the same face.
 *
 * `streaming` adds a blinking sage caret at the end of our line. `fresh`
 * animates the line in; only the newest line should be fresh, or a reload
 * replays the whole transcript.
 */
function Message({
    role,
    time,
    streaming = false,
    fresh = false,
    className,
    children,
    ...props
}: React.ComponentProps<"div"> & {
    role: "agent" | "guardian";
    /** Shown on hover only. */
    time?: string;
    streaming?: boolean;
    fresh?: boolean;
}) {
    const agent = role === "agent";

    return (
        <div
            data-slot="message"
            data-role={role}
            className={cn(
                "group/message flex w-full flex-col gap-1",
                agent ? "items-start" : "items-end",
                fresh && "rise",
                className,
            )}
            {...props}
        >
            {agent ? (
                <div className="flex max-w-[65ch] items-start gap-3">
                    <BrambleMark className="mt-1 text-ink-3" />
                    <p className="min-w-0 text-ink">
                        {children}
                        {streaming ? (
                            <span
                                aria-hidden
                                className="caret ml-0.5 inline-block h-[1em] w-[2px] translate-y-[0.15em] bg-sage"
                            />
                        ) : null}
                    </p>
                </div>
            ) : (
                <p className="max-w-[60%] rounded-2xl rounded-br-md bg-canvas-deep px-4 py-3 text-ink">
                    {children}
                </p>
            )}
            {time ? (
                <span
                    className={cn(
                        "text-[13px] leading-5 text-ink-3 opacity-0 transition-opacity group-hover/message:opacity-100",
                        agent && "pl-8",
                    )}
                >
                    {time}
                </span>
            ) : null}
        </div>
    );
}

export { Message };
