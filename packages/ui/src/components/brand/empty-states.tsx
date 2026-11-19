import type * as React from "react";

import { Mascot } from "./mascot";

type SvgProps = React.ComponentProps<"svg">;

function frame(props: SvgProps, label: string, children: React.ReactNode) {
    return (
        <svg
            viewBox="0 0 320 240"
            role="img"
            aria-label={label}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {children}
        </svg>
    );
}

/** Empty state: no Children (profiles) yet — Pip holds out an empty name tag. */
export function EmptyChildrenScene(props: SvgProps) {
    return frame(
        props,
        "Pip the fox cub next to a blank name tag",
        <>
            <ellipse
                cx="160"
                cy="206"
                rx="120"
                ry="14"
                fill="var(--sage-soft)"
                stroke="none"
            />
            <Mascot x={40} y={60} width={150} height={150} aria-hidden />
            {/* blank name tag */}
            <rect
                x="196"
                y="96"
                width="92"
                height="60"
                rx="12"
                fill="var(--paper)"
            />
            <path d="M212 118 h60 M212 134 h42" strokeWidth={3} stroke="var(--sky-soft)" />
            <circle cx="242" cy="88" r="6" fill="var(--coral)" />
            <path d="M242 94 v6" strokeWidth={3} />
            {/* sparkle */}
            <path d="M268 60 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4 Z" fill="var(--sky-soft)" strokeWidth={3} />
        </>,
    );
}

/** Empty state: Library has no Books yet — a bare shelf, Pip peeking over it. */
export function EmptyLibraryScene(props: SvgProps) {
    return frame(
        props,
        "Pip the fox cub peeking over an empty bookshelf",
        <>
            <ellipse
                cx="160"
                cy="212"
                rx="130"
                ry="12"
                fill="var(--sage-soft)"
                stroke="none"
            />
            {/* empty shelf */}
            <rect
                x="70"
                y="120"
                width="180"
                height="16"
                rx="8"
                fill="color-mix(in oklch, var(--coral), var(--ink) 35%)"
            />
            <rect
                x="70"
                y="184"
                width="180"
                height="16"
                rx="8"
                fill="color-mix(in oklch, var(--coral), var(--ink) 35%)"
            />
            <path d="M86 136 v48 M234 136 v48" />
            {/* one lonely bookmark ribbon on the shelf */}
            <path d="M150 120 v-26 l10 8 10 -8 v26" fill="var(--coral-soft)" strokeWidth={3} />
            {/* Pip peeking from behind the shelf */}
            <Mascot x={190} y={30} width={110} height={110} aria-hidden />
            {/* dust mote sparkles */}
            <path d="M60 80 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z" fill="var(--sky-soft)" strokeWidth={3} />
        </>,
    );
}

/** Empty state: nothing generating — Pip napping under a crescent moon. */
export function EmptyGeneratingScene(props: SvgProps) {
    return frame(
        props,
        "Pip the fox cub napping under a crescent moon and stars",
        <>
            <ellipse
                cx="160"
                cy="206"
                rx="120"
                ry="14"
                fill="var(--sky-soft)"
                stroke="none"
            />
            {/* moon */}
            <path
                d="M250 58 a30 30 0 1 0 22 50 a24 24 0 1 1 -22 -50 Z"
                fill="var(--coral-soft)"
            />
            {/* stars */}
            <path d="M74 50 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4 Z" fill="var(--paper)" strokeWidth={3} />
            <path d="M140 34 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z" fill="var(--paper)" strokeWidth={3} />
            {/* sleeping Pip */}
            <Mascot x={80} y={70} width={140} height={140} aria-hidden />
            {/* zzz */}
            <g strokeWidth={3}>
                <path d="M212 96 h16 l-16 14 h16" />
                <path d="M236 72 h12 l-12 11 h12" />
            </g>
        </>,
    );
}
