"use client";

import { MoonMark, SunMark } from "@bramble/ui/components/sketch/doodles";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

/**
 * The lamp switch: one drawn button that turns the page from night to day.
 *
 * It renders its own frame on the server and fills the mark in only after
 * mount — before hydration we do not know which theme is in force, and a
 * sun that flips to a moon on load is worse than a moment of blank paper.
 * The frame is the same size either way, so nothing shifts.
 */
export function ThemeToggle({ className }: { className?: string }) {
    const { resolvedTheme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);

    useEffect(() => setMounted(true), []);

    const isDark = resolvedTheme !== "light";
    const next = isDark ? "light" : "dark";

    return (
        <button
            type="button"
            onClick={() => setTheme(next)}
            aria-label={
                mounted
                    ? isDark
                        ? "Switch to the light page"
                        : "Switch to the dark page"
                    : "Switch theme"
            }
            title={mounted ? (isDark ? "Light" : "Night") : undefined}
            className={`sketch-btn ink-rough-soft size-11 shrink-0 rounded-full p-0 ${className ?? ""}`}
        >
            {mounted ? (
                isDark ? (
                    <MoonMark className="size-5" />
                ) : (
                    <SunMark className="size-5" />
                )
            ) : (
                <span className="size-5" />
            )}
        </button>
    );
}

export default ThemeToggle;
