"use client";

import {
    MoonMark,
    SunMark,
    PanelMark,
} from "@bramble/ui/components/sketch/doodles";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

const CHOICES = [
    { value: "light", label: "Day", note: "cream paper", Mark: SunMark },
    { value: "dark", label: "Night", note: "cocoa paper", Mark: MoonMark },
    {
        value: "system",
        label: "Match my device",
        note: "follows your settings",
        Mark: PanelMark,
    },
] as const;

/**
 * The theme switch.
 *
 * It renders a disabled row until mounted, because `theme` is read from this
 * browser's storage and the server has no idea what it says — drawing the
 * selected state before hydration would mean drawing the wrong one and then
 * snapping. One frame of "nothing is selected" is the honest version of not
 * knowing yet.
 */
export default function ThemeChoice() {
    const { theme, setTheme } = useTheme();
    const [ready, setReady] = useState(false);

    useEffect(() => setReady(true), []);

    return (
        <div
            role="radiogroup"
            aria-label="Theme"
            className="grid gap-3 sm:grid-cols-3"
        >
            {CHOICES.map((choice) => {
                const selected = ready && theme === choice.value;
                return (
                    <button
                        key={choice.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={!ready}
                        onClick={() => setTheme(choice.value)}
                        data-active={selected}
                        className="sketch-line bg-card focus-visible:ring-ring data-[active=true]:border-coral data-[active=true]:bg-coral-soft flex cursor-pointer flex-col items-start gap-1.5 rounded-2xl px-4 py-3.5 text-left outline-hidden transition-colors focus-visible:ring-2 disabled:opacity-60"
                    >
                        <choice.Mark className="text-coral size-5" />
                        <span className="font-semibold">{choice.label}</span>
                        <span className="text-muted-foreground text-sm leading-tight">
                            {choice.note}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
