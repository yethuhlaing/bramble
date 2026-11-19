import type * as React from "react";

import { Mascot } from "./mascot";

/**
 * Landing hero scene: cream sky, pastel hills, a big open book on the
 * meadow with Pip beside it. Same ink-outline style as the mascot.
 */
export function HeroScene(props: React.ComponentProps<"svg">) {
    return (
        <svg
            viewBox="0 0 640 400"
            role="img"
            aria-label="Pip the fox cub beside a big open storybook on a pastel meadow"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {/* sky */}
            <rect
                x="0"
                y="0"
                width="640"
                height="400"
                fill="var(--cream)"
                stroke="none"
            />
            {/* sun */}
            <circle cx="540" cy="76" r="34" fill="var(--coral-soft)" />
            <path d="M540 26 v-12 M540 126 v12 M490 76 h-12 M590 76 h12 M505 41 l-9 -9 M575 111 l9 9 M575 41 l9 -9 M505 111 l-9 9" />
            {/* clouds */}
            <path
                d="M120 70 q10 -22 34 -18 q8 -16 28 -12 q20 4 18 22 q16 2 12 16 q-4 12 -20 10 l-64 0 q-14 -2 -8 -18 Z"
                fill="var(--paper)"
            />
            <path
                d="M360 46 q8 -16 26 -13 q6 -12 22 -9 q16 3 14 17 q12 2 9 12 q-3 9 -15 8 l-50 0 q-11 -2 -6 -15 Z"
                fill="var(--paper)"
            />
            {/* hills */}
            <path
                d="M-10 300 Q140 210 330 280 Q380 296 420 300 L420 410 L-10 410 Z"
                fill="var(--sage-soft)"
            />
            <path
                d="M300 320 Q470 230 660 300 L660 410 L300 410 Z"
                fill="var(--sage)"
            />
            <path d="M-10 340 Q320 290 650 345 L650 410 L-10 410 Z" fill="var(--sky-soft)" />
            {/* big open book on the meadow */}
            <g>
                <path
                    d="M180 330 L180 262 Q235 242 290 262 L290 330 Q235 310 180 330 Z"
                    fill="var(--paper)"
                />
                <path
                    d="M400 330 L400 262 Q345 242 290 262 L290 330 Q345 310 400 330 Z"
                    fill="var(--paper)"
                />
                <path d="M290 262 L290 330" />
                <path d="M205 278 Q240 266 268 274 M205 296 Q240 284 268 292" strokeWidth={3} stroke="var(--sky)" />
                <path d="M312 274 Q340 266 375 278 M312 292 Q340 284 375 296" strokeWidth={3} stroke="var(--sky)" />
            </g>
            {/* Pip sitting beside the book */}
            <Mascot x={420} y={200} width={150} height={150} aria-hidden />
            {/* little flowers */}
            <g strokeWidth={3}>
                <circle cx="110" cy="352" r="6" fill="var(--coral)" />
                <path d="M110 358 v14" />
                <circle cx="560" cy="362" r="6" fill="var(--sky)" />
                <path d="M560 368 v12" />
                <circle cx="330" cy="372" r="6" fill="var(--coral-soft)" />
                <path d="M330 378 v10" />
            </g>
        </svg>
    );
}
