import type * as React from "react";

/**
 * Illustrated Scenario covers (W5).
 *
 * The Scenario gallery is a shelf of picture-book covers, not a list of rows,
 * so every catalogue entry needs art before anyone has drawn art for it. One
 * motif per Scenario category, in the house contract (ink outlines
 * `var(--ink)`, stroke width 4 on a 320x240 frame, flat palette fills, round
 * caps and joins) — see `mascot.tsx`.
 *
 * Deliberately a *category* motif rather than a per-Scenario one: a new
 * Scenario is authored through `scenario.create` with no deploy, so the
 * gallery must be able to draw a cover for a Scenario this code has never
 * heard of.
 */

/** Mirrors SCENARIO_CATEGORIES in @bramble/story (kept loose: no dependency). */
export type ScenarioCoverCategory =
    | "family-changes"
    | "fears"
    | "body-and-health"
    | "behaviour"
    | "school-and-social"
    | "loss-and-grief";

type SvgProps = React.ComponentProps<"svg">;

const LABELS: Record<ScenarioCoverCategory, string> = {
    "family-changes": "A house with two joined hearts above it",
    fears: "A night-light glowing beside a bed",
    "body-and-health": "A plaster and a kind-faced thermometer",
    behaviour: "A storm cloud clearing into a rainbow",
    "school-and-social": "A satchel and a classroom door",
    "loss-and-grief": "A paper boat floating under a crescent moon",
};

/** Flat background wash per category, so a shelf of covers reads as varied. */
const WASHES: Record<ScenarioCoverCategory, string> = {
    "family-changes": "var(--sage-soft)",
    fears: "var(--canvas-deep)",
    "body-and-health": "var(--sage-soft)",
    behaviour: "var(--canvas-deep)",
    "school-and-social": "var(--sage-soft)",
    "loss-and-grief": "var(--sage-soft)",
};

const MOTIFS: Record<ScenarioCoverCategory, React.ReactNode> = {
    "family-changes": (
        <>
            <path d="M80 160 v-54 l56 -40 56 40 v54 Z" fill="var(--paper)" />
            <path d="M68 108 L136 58 L204 108" />
            <rect
                x="120"
                y="124"
                width="32"
                height="36"
                rx="4"
                fill="var(--sage)"
            />
            <path
                d="M214 70 q10 -16 22 -4 q12 -12 22 4 q0 18 -22 32 q-22 -14 -22 -32 Z"
                fill="var(--sage)"
            />
            <path
                d="M236 104 q8 -12 18 -2 q10 -10 18 2 q0 14 -18 26 q-18 -12 -18 -26 Z"
                fill="var(--sage-soft)"
            />
        </>
    ),
    fears: (
        <>
            <rect
                x="56"
                y="118"
                width="140"
                height="54"
                rx="10"
                fill="var(--paper)"
            />
            <path d="M56 136 h140" />
            <rect
                x="64"
                y="100"
                width="48"
                height="26"
                rx="10"
                fill="var(--canvas)"
            />
            <circle cx="244" cy="118" r="26" fill="var(--sage-soft)" />
            <path d="M244 144 v28 M226 172 h36" />
            <path
                d="M244 78 l5 13 13 5 -13 5 -5 13 -5 -13 -13 -5 13 -5 Z"
                fill="var(--paper)"
                strokeWidth={3}
            />
        </>
    ),
    "body-and-health": (
        <>
            <rect
                x="70"
                y="96"
                width="112"
                height="52"
                rx="26"
                fill="var(--canvas)"
                transform="rotate(-12 126 122)"
            />
            <ellipse
                cx="126"
                cy="122"
                rx="22"
                ry="18"
                fill="var(--sage-soft)"
                stroke="none"
                transform="rotate(-12 126 122)"
            />
            <rect
                x="216"
                y="64"
                width="22"
                height="80"
                rx="11"
                fill="var(--paper)"
            />
            <circle cx="227" cy="156" r="22" fill="var(--sage)" />
            <circle cx="220" cy="152" r="3" fill="var(--ink)" stroke="none" />
            <circle cx="234" cy="152" r="3" fill="var(--ink)" stroke="none" />
            <path d="M219 163 q8 7 16 0" />
        </>
    ),
    behaviour: (
        <>
            <path
                d="M86 110 a26 26 0 0 1 24 -32 a30 30 0 0 1 56 6 a24 24 0 0 1 -4 48 h-58 a24 24 0 0 1 -18 -22 Z"
                fill="var(--paper)"
            />
            <path d="M112 140 l-10 24 M136 140 l-10 24 M160 140 l-10 24" />
            <path
                d="M186 176 a68 68 0 0 1 68 -68"
                stroke="var(--sage)"
                strokeWidth={12}
                fill="none"
            />
            <path
                d="M186 176 a54 54 0 0 1 54 -54"
                stroke="var(--sage)"
                strokeWidth={12}
                fill="none"
            />
        </>
    ),
    "school-and-social": (
        <>
            <rect
                x="178"
                y="56"
                width="88"
                height="124"
                rx="8"
                fill="var(--paper)"
            />
            <circle cx="250" cy="120" r="5" fill="var(--ink)" stroke="none" />
            <rect
                x="58"
                y="104"
                width="100"
                height="74"
                rx="12"
                fill="var(--sage)"
            />
            <path d="M58 132 h100" />
            <path d="M86 104 v-12 a22 22 0 0 1 44 0 v12" fill="none" />
            <rect
                x="92"
                y="140"
                width="32"
                height="20"
                rx="6"
                fill="var(--canvas)"
            />
        </>
    ),
    "loss-and-grief": (
        <>
            <path
                d="M240 52 a30 30 0 1 0 22 50 a24 24 0 1 1 -22 -50 Z"
                fill="var(--canvas)"
            />
            <path d="M78 150 h100 l-18 28 h-64 Z" fill="var(--paper)" />
            <path d="M128 150 v-62 l44 62 Z" fill="var(--sage-soft)" />
            <path d="M128 150 L84 150 L128 100 Z" fill="var(--paper)" />
            <path
                d="M52 190 q24 -12 48 0 t48 0 t48 0 t48 0"
                stroke="var(--ink-2)"
                fill="none"
            />
        </>
    ),
};

/**
 * One Scenario's cover tile art. An unknown category (authored after this
 * build) falls back to the gentlest motif rather than an empty frame.
 */
export function ScenarioCover({
    category,
    ...props
}: SvgProps & { category: string }) {
    const key = (
        category in MOTIFS ? category : "school-and-social"
    ) as ScenarioCoverCategory;

    return (
        <svg
            viewBox="0 0 320 240"
            role="img"
            aria-label={LABELS[key]}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            <rect width="320" height="240" fill={WASHES[key]} stroke="none" />
            {MOTIFS[key]}
        </svg>
    );
}
