"use client";

import { Button } from "@bramble/ui/components/button";
import { cn } from "@bramble/ui/lib/utils";
import { ArrowUp } from "lucide-react";
import * as React from "react";

/*
 * The one box a Guardian types into: the hero's static one, the Home's, the
 * edit chat's. Chips above the words, tools and the send button under them.
 *
 * `interactive={false}` renders the same markup inert — the hero shows the
 * shape and routes any click to the real thing with its own overlay.
 */
function Composer({
    value,
    onChange,
    onSubmit,
    placeholder,
    disabled = false,
    submitOnEnter = true,
    autoFocus = false,
    rows = 2,
    maxLength,
    chips,
    tools,
    interactive = true,
    submitLabel = "Send",
    className,
    "aria-label": ariaLabel,
}: {
    value: string;
    onChange?: (value: string) => void;
    onSubmit?: () => void;
    placeholder?: string;
    disabled?: boolean;
    /** Bare Enter sends; Shift+Enter breaks the line. Cmd/Ctrl+Enter always sends. */
    submitOnEnter?: boolean;
    autoFocus?: boolean;
    rows?: number;
    maxLength?: number;
    /** The row above the words: child chips, a status. */
    chips?: React.ReactNode;
    /** The left of the footer: template picker and the like. */
    tools?: React.ReactNode;
    interactive?: boolean;
    submitLabel?: string;
    className?: string;
    "aria-label"?: string;
}) {
    const inert = !interactive;
    const ready = value.trim().length > 0 && !disabled;

    return (
        <form
            data-slot="composer"
            aria-hidden={inert || undefined}
            onSubmit={(event) => {
                event.preventDefault();
                if (ready) onSubmit?.();
            }}
            className={cn(
                "flex flex-col gap-2 rounded-[22px] border border-hairline bg-paper p-2 transition-[border-color,box-shadow] duration-fast ease-gentle focus-within:border-sage focus-within:ring-4 focus-within:ring-sage/15",
                inert && "pointer-events-none",
                className,
            )}
        >
            {chips ? (
                <div className="flex flex-wrap items-center gap-1.5 px-2 pt-1">
                    {chips}
                </div>
            ) : null}
            <textarea
                value={value}
                rows={rows}
                maxLength={maxLength}
                disabled={disabled}
                autoFocus={autoFocus}
                readOnly={inert}
                tabIndex={inert ? -1 : undefined}
                aria-label={ariaLabel}
                placeholder={placeholder}
                onChange={(event) => onChange?.(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    const explicit = event.metaKey || event.ctrlKey;
                    const bare = submitOnEnter && !event.shiftKey;
                    if (explicit || bare) {
                        event.preventDefault();
                        if (ready) onSubmit?.();
                    }
                }}
                className="field-sizing-content max-h-56 w-full resize-none bg-transparent px-3 py-2 text-[15px] leading-6 text-ink outline-none placeholder:text-ink-3 disabled:opacity-60"
            />
            <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1">{tools}</div>
                <Button
                    type="submit"
                    size="icon"
                    aria-label={submitLabel}
                    disabled={!ready}
                    tabIndex={inert ? -1 : undefined}
                >
                    <ArrowUp />
                </Button>
            </div>
        </form>
    );
}

export { Composer };
