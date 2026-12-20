import type * as React from "react";

/**
 * Drawn answer marks for Intake (W5).
 *
 * Intake questions are authored by content ops as plain declared options
 * (`intakeQuestionSchema`), so nothing in the data says what an option looks
 * like. Rather than ship a form wall of radio buttons, each option gets a
 * drawn mark chosen by its position, so a Guardian picks a *shape* with a
 * thumb and the screen reads as a storybook page. The mark carries no
 * meaning — the label does — so it is `aria-hidden` at every call site.
 *
 * House contract as in `mascot.tsx`: ink outlines, stroke width 4 on a
 * 48-unit frame, flat palette fills, round caps and joins.
 */

type SvgProps = React.ComponentProps<"svg">;

const SHAPES = [
    { fill: "var(--sage)", d: "M24 8 a16 16 0 1 1 -0.1 0 Z" },
    {
        fill: "var(--sage)",
        d: "M24 6 l5 12 13 1 -10 9 3 13 -11 -7 -11 7 3 -13 -10 -9 13 -1 Z",
    },
    { fill: "var(--ink-2)", d: "M10 14 h28 v22 h-28 Z" },
    { fill: "var(--sage-soft)", d: "M24 7 l17 17 -17 17 -17 -17 Z" },
    {
        fill: "var(--sage-soft)",
        d: "M24 40 q-16 -10 -16 -20 a9 9 0 0 1 16 -5 a9 9 0 0 1 16 5 q0 10 -16 20 Z",
    },
    {
        fill: "var(--canvas-deep)",
        d: "M24 8 q14 8 14 20 a14 14 0 0 1 -28 0 q0 -12 14 -20 Z",
    },
    {
        fill: "var(--canvas)",
        d: "M8 30 a10 10 0 0 1 6 -19 a12 12 0 0 1 22 2 a9 9 0 0 1 2 17 Z",
    },
    { fill: "var(--paper)", d: "M12 36 l6 -24 h12 l6 24 Z" },
] as const;

/**
 * The mark for the option at `index`. Cycles, so a Scenario with the maximum
 * eight options still gets eight distinct shapes.
 */
export function ChoiceMark({ index, ...props }: SvgProps & { index: number }) {
    const shape = SHAPES[index % SHAPES.length] ?? SHAPES[0];

    return (
        <svg
            viewBox="0 0 48 48"
            aria-hidden
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            <path d={shape.d} fill={shape.fill} />
        </svg>
    );
}

/** Yes: a thumbs-free tick in a warm disc. Paired with `NoMark`. */
export function YesMark(props: SvgProps) {
    return (
        <svg
            viewBox="0 0 48 48"
            aria-hidden
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            <circle cx="24" cy="24" r="17" fill="var(--sage-soft)" />
            <path d="M15 24 l7 7 12 -14" />
        </svg>
    );
}

/** No: an open circle with a soft cross. Never red — this is not an error. */
export function NoMark(props: SvgProps) {
    return (
        <svg
            viewBox="0 0 48 48"
            aria-hidden
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            <circle cx="24" cy="24" r="17" fill="var(--canvas)" />
            <path d="M17 17 l14 14 M31 17 l-14 14" />
        </svg>
    );
}
