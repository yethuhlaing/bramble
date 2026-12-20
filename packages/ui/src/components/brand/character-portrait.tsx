import type * as React from "react";

/**
 * A drawn stand-in for one Child on the Home scene (W3) and anywhere a
 * Profile needs a face (W4). Deliberately NOT a likeness: ADR 0005 keeps
 * photographs out of the product, and the real Hero art is generated from
 * declared traits, not drawn here.
 *
 * `tone` picks the flat fill from the palette so two Children sitting next
 * to each other read as two characters: ink outlines, stroke width 4 on a
 * 200-unit viewBox, flat fills.
 */
export const PORTRAIT_TONES = ["sage", "ink"] as const;

const FILLS: Record<PortraitTone, { fill: string; soft: string }> = {
    sage: { fill: "var(--sage)", soft: "var(--sage-soft)" },
    ink: { fill: "var(--ink-2)", soft: "var(--canvas-deep)" },
};

export type PortraitTone = (typeof PORTRAIT_TONES)[number];

/** Deterministic tone for a Child, so a card keeps its colour across visits. */
export function portraitTone(seed: string): PortraitTone {
    let hash = 0;
    for (const char of seed) {
        hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003;
    }
    return PORTRAIT_TONES[hash % PORTRAIT_TONES.length] as PortraitTone;
}

export function CharacterPortrait({
    tone = "sage",
    ...props
}: React.ComponentProps<"svg"> & { tone?: PortraitTone }) {
    const { fill, soft } = FILLS[tone];

    return (
        <svg
            viewBox="0 0 200 200"
            role="img"
            aria-label="A drawn storybook character"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {/* shoulders */}
            <path d="M44 200 Q46 150 100 142 Q154 150 156 200 Z" fill={fill} />
            <path d="M100 142 v30" strokeWidth={3} />
            {/* head */}
            <circle cx="100" cy="88" r="48" fill="var(--paper)" />
            {/* hair */}
            <path
                d="M52 84 Q56 32 100 32 Q144 32 148 84 Q136 62 100 62 Q64 62 52 84 Z"
                fill={fill}
            />
            <path d="M52 84 Q44 108 50 126" fill={soft} strokeWidth={3} />
            <path d="M148 84 Q156 108 150 126" fill={soft} strokeWidth={3} />
            {/* blush */}
            <circle cx="70" cy="102" r="8" fill={soft} stroke="none" />
            <circle cx="130" cy="102" r="8" fill={soft} stroke="none" />
            {/* eyes */}
            <circle cx="84" cy="88" r="5" fill="var(--ink)" stroke="none" />
            <circle cx="116" cy="88" r="5" fill="var(--ink)" stroke="none" />
            <circle cx="86" cy="86" r="1.6" fill="var(--paper)" stroke="none" />
            <circle
                cx="118"
                cy="86"
                r="1.6"
                fill="var(--paper)"
                stroke="none"
            />
            {/* smile */}
            <path d="M86 112 Q100 124 114 112" />
        </svg>
    );
}
