import type * as React from "react";

type SvgProps = React.ComponentProps<"svg">;

const WOOD = "color-mix(in oklch, var(--coral), var(--ink) 35%)";
const WOOD_LIGHT = "color-mix(in oklch, var(--coral), var(--ink) 20%)";

/**
 * Home scene layers (consumed by W3). Stack them: HomeBackdrop fills the
 * screen, HomeShelf sits on it, HomeOpenBook is the centrepiece.
 * Same ink-outline style and palette as the mascot.
 */
export function HomeBackdrop(props: SvgProps) {
    return (
        <svg
            viewBox="0 0 1440 900"
            preserveAspectRatio="xMidYMid slice"
            role="img"
            aria-label="A warm storybook room with pastel hills through a window"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            <rect width="1440" height="900" fill="var(--cream)" stroke="none" />
            {/* soft wall wash */}
            <path
                d="M0 0 H1440 V520 Q720 580 0 520 Z"
                fill="var(--paper)"
                stroke="none"
            />
            {/* window with hills */}
            <g>
                <rect x="980" y="90" width="320" height="260" rx="24" fill="var(--sky-soft)" />
                <path
                    d="M985 270 Q1090 210 1200 258 Q1260 280 1296 272 L1296 326 Q1140 346 985 326 Z"
                    fill="var(--sage-soft)"
                    stroke="none"
                />
                <circle cx="1230" cy="160" r="26" fill="var(--coral-soft)" />
                <path d="M1140 90 v260 M980 220 h320" />
                <rect x="980" y="90" width="320" height="260" rx="24" />
            </g>
            {/* bunting */}
            <g strokeWidth={3}>
                <path d="M120 110 Q400 170 680 110" fill="none" />
                <path d="M220 131 l16 30 -32 2 Z" fill="var(--coral-soft)" />
                <path d="M330 148 l16 30 -32 2 Z" fill="var(--sage-soft)" />
                <path d="M440 152 l16 30 -32 2 Z" fill="var(--sky-soft)" />
                <path d="M550 140 l16 30 -32 2 Z" fill="var(--coral-soft)" />
            </g>
            {/* warm floor */}
            <path d="M0 640 Q720 580 1440 640 L1440 900 L0 900 Z" fill="var(--sage-soft)" stroke="none" />
            <path d="M0 640 Q720 580 1440 640" />
            {/* rug */}
            <ellipse cx="720" cy="760" rx="360" ry="90" fill="var(--sky-soft)" />
            <ellipse cx="720" cy="760" rx="280" ry="66" fill="var(--paper)" strokeWidth={3} />
        </svg>
    );
}

export function HomeShelf(props: SvgProps) {
    return (
        <svg
            viewBox="0 0 1200 300"
            role="img"
            aria-label="A wooden bookshelf with a few pastel books"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {/* shelf board */}
            <rect x="40" y="220" width="1120" height="28" rx="14" fill={WOOD} />
            <rect x="80" y="248" width="24" height="40" rx="8" fill={WOOD_LIGHT} />
            <rect x="1096" y="248" width="24" height="40" rx="8" fill={WOOD_LIGHT} />
            {/* books */}
            <g>
                <rect x="140" y="120" width="52" height="100" rx="8" fill="var(--coral)" />
                <rect x="196" y="104" width="52" height="116" rx="8" fill="var(--sky)" />
                <rect x="252" y="132" width="46" height="88" rx="8" fill="var(--sage)" />
                <path d="M160 140 h12 M216 124 h12 M270 152 h10" strokeWidth={3} stroke="var(--cream)" />
                {/* leaning book */}
                <path
                    d="M330 220 L362 112 Q368 100 380 104 L412 116 Q422 122 418 134 L386 232 Z"
                    fill="var(--coral-soft)"
                />
            </g>
        </svg>
    );
}

/**
 * The way out of the scene: a small door in the corner of the room, which is
 * how a Guardian reaches the account screen (W7). A door rather than a gear,
 * because nothing on the Home is a settings menu.
 */
export function HomeDoor(props: SvgProps) {
    return (
        <svg
            viewBox="0 0 160 240"
            role="img"
            aria-label="A small wooden door in the corner of the room"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {/* frame */}
            <rect x="16" y="16" width="128" height="212" rx="20" fill={WOOD_LIGHT} />
            {/* door leaf */}
            <rect x="34" y="34" width="92" height="194" rx="14" fill={WOOD} />
            {/* panels */}
            <rect x="50" y="52" width="60" height="62" rx="10" strokeWidth={3} fill="var(--coral-soft)" />
            <rect x="50" y="130" width="60" height="78" rx="10" strokeWidth={3} fill="var(--coral-soft)" />
            {/* handle */}
            <circle cx="112" cy="134" r="7" fill="var(--cream)" strokeWidth={3} />
        </svg>
    );
}

export function HomeOpenBook(props: SvgProps) {
    return (
        <svg
            viewBox="0 0 600 400"
            role="img"
            aria-label="A big open storybook"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {/* cover */}
            <path
                d="M60 330 L60 110 Q180 60 300 110 Q420 60 540 110 L540 330 Q420 280 300 330 Q180 280 60 330 Z"
                fill="var(--coral)"
            />
            {/* left page */}
            <path
                d="M84 310 L84 118 Q190 78 296 118 L296 310 Q190 272 84 310 Z"
                fill="var(--paper)"
            />
            {/* right page */}
            <path
                d="M516 310 L516 118 Q410 78 304 118 L304 310 Q410 272 516 310 Z"
                fill="var(--paper)"
            />
            <path d="M300 112 L300 316" />
            {/* page content hints */}
            <g strokeWidth={3} stroke="var(--sky)">
                <path d="M116 150 Q190 128 264 146" />
                <path d="M116 176 Q190 154 264 172" />
                <path d="M336 146 Q410 128 484 150" />
                <path d="M336 172 Q410 154 484 176" />
            </g>
            {/* little illustration spots */}
            <circle cx="160" cy="226" r="26" fill="var(--sage-soft)" strokeWidth={3} />
            <circle cx="430" cy="226" r="26" fill="var(--coral-soft)" strokeWidth={3} />
            {/* bookmark */}
            <path d="M300 112 v-34 l14 12 14 -12 v40" fill="var(--sage)" strokeWidth={3} />
        </svg>
    );
}
