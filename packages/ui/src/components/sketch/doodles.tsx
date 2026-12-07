import type * as React from "react";

/**
 * The marks. Every icon in the product is drawn here, by one hand, on a
 * 24-unit grid with a 2-unit stroke in `currentColor` and round ends.
 *
 * They are deliberately not from an icon set. A Lucide glyph beside a
 * hand-drawn card reads as a pasted sticker, and the whole page stops being
 * a drawing. Paths wobble a little on purpose — a `q`/`c` where a straight
 * line would do — so the shapes survive without the ink filter too.
 */

type Mark = React.ComponentProps<"svg">;

function mark(children: React.ReactNode) {
    return function Drawn({ className, ...props }: Mark) {
        return (
            <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                focusable="false"
                className={className}
                {...props}
            >
                {children}
            </svg>
        );
    };
}

/** Night: the theme the product opens in. */
export const MoonMark = mark(
    <path d="M20.2 14.6c-1.4.7-3 1-4.6.7A7.6 7.6 0 0 1 10 6.1c.1-.9.4-1.7.8-2.5-4 .6-7 4.2-6.7 8.4a8.3 8.3 0 0 0 9.1 7.6c3.5-.3 6.3-2.6 7-5z" />,
);

/** Day. Rays are separate strokes so they look flicked on, not radiated. */
export const SunMark = mark(
    <>
        <circle cx="12" cy="12" r="4.2" />
        <path d="M12 2.4v2.3M12 19.3v2.3M4.2 4.5l1.7 1.7M18.1 18.1l1.7 1.7M2.4 12.2h2.3M19.3 11.8h2.3M4.5 19.8l1.7-1.7M18.1 5.9l1.7-1.7" />
    </>,
);

/** A story: a book opened flat, with the spine drawn as one pulled line. */
export const BookMark = mark(
    <>
        <path d="M12 6.4C10.2 4.9 7.6 4.3 4 4.6v13c3.6-.3 6.2.3 8 1.8 1.8-1.5 4.4-2.1 8-1.8v-13c-3.6-.3-6.2.3-8 1.8z" />
        <path d="M12 6.4v13" />
    </>,
);

/**
 * A Film: one frame with its two sprocket rails, and a play nib drawn in the
 * middle of it — a picture that moves, not a camera.
 */
export const FilmMark = mark(
    <>
        <path d="M4.7 4.5h14.6c.8 0 1.3.5 1.3 1.3v12.5c0 .8-.5 1.2-1.3 1.2H4.7c-.8 0-1.3-.4-1.3-1.2V5.8c0-.8.5-1.3 1.3-1.3z" />
        <path d="M6.9 4.7v14.7M17.1 4.6c-.1 4.9-.1 9.8 0 14.8" />
        <path d="M10.4 9.3v5.4l4.1-2.8z" />
    </>,
);

/** The Library: books stood up, one leaning the way one always does. */
export const ShelfMark = mark(
    <>
        <path d="M3.2 20.3h17.6" />
        <path d="M5.6 20V9.2h2.9V20M9.4 20V7.4h2.8V20M13.1 20V10h2.7V20" />
        <path d="M17.1 20.1 19 9.6l2.2.5-1.6 10.1" />
    </>,
);

/** Account: a door left ajar, the way out of the app. */
export const DoorMark = mark(
    <>
        <path d="M5.4 20.4h13.2" />
        <path d="M7.4 20.2V4.6l8-1.2v17.6l-8-.8z" />
        <circle cx="13.4" cy="12.4" r="0.9" fill="currentColor" stroke="none" />
    </>,
);

/** Add. Two strokes crossed, not a glyph. */
export const PlusMark = mark(<path d="M12 4.6v14.6M4.7 12h14.5" />);

/** Onward. The arrowhead is drawn in one go, so it tilts. */
export const ArrowMark = mark(
    <path d="M3.6 12.2c5.4-.4 11.2-.4 16.8-.2M14.8 6.6c1.8 2 3.6 3.8 5.6 5.4-2 1.6-3.8 3.4-5.6 5.4" />,
);

/** Good. A tick with the overshoot a real one has. */
export const TickMark = mark(
    <path d="M4.4 12.8c2.2 1.6 3.8 3.3 4.9 5.2C11.6 12.4 15 7.6 19.8 4.3" />,
);

/** A star, scratched in five strokes rather than closed cleanly. */
export const StarMark = mark(
    <path d="M12 3.6 14.5 9.3l6.2.5-4.7 4.1 1.4 6.1L12 16.8l-5.4 3.2 1.4-6.1-4.7-4.1 6.2-.5z" />,
);

/** The mark beside a sentence someone wants you to read. */
export const SparkMark = mark(
    <path d="M12 3.4c.9 4.7 2.9 7.1 8.6 8.6-5.7 1.5-7.7 3.9-8.6 8.6-.9-4.7-2.9-7.1-8.6-8.6 5.7-1.5 7.7-3.9 8.6-8.6z" />,
);

/** Home: a house with a chimney, drawn in two pulls. */
export const HouseMark = mark(
    <>
        <path d="M3.4 11.2 12 4.1l8.6 7.1" />
        <path d="M5.6 10.2v9.6h12.8v-9.6" />
        <path d="M9.8 19.8v-5.2h4.4v5.2" />
    </>,
);

/** A child: a round head and two shoulders, the way a child draws a person. */
export const FaceMark = mark(
    <>
        <circle cx="12" cy="8.2" r="4.1" />
        <path d="M4.6 20.2c.6-4 3.6-6 7.4-6s6.8 2 7.4 6" />
    </>,
);

/** Writing: a pencil held at an angle, with the nib left open. */
export const PencilMark = mark(
    <>
        <path d="M4.3 19.9 5.1 16l10-10a2 2 0 0 1 2.9.1l.9.9a2 2 0 0 1 .1 2.9l-10 10z" />
        <path d="M13.6 7.4 16.8 10.6" />
        <path d="M5.1 16l2.9 3" />
    </>,
);

/** The menu, on a small screen: three lines, none of them straight. */
export const MenuMark = mark(
    <path d="M4.2 7.2c5.3-.5 10.6-.5 15.8-.1M4.2 12.1c5.3-.4 10.6-.4 15.8 0M4.2 17c5.3-.5 10.6-.4 15.8 0" />,
);

/** Close: two strokes crossed past each other, the way a hand crosses out. */
export const CrossMark = mark(
    <path d="M5.6 5.4c4.4 4.2 8.6 8.6 12.8 13.2M18.4 5.4C14.2 9.8 9.8 14 5.4 18.6" />,
);

/** Fold the sidebar away: a page with its edge pushed in. */
export const PanelMark = mark(
    <>
        <rect x="3.4" y="4.4" width="17.2" height="15.2" rx="2.2" />
        <path d="M9.6 4.6v14.8" />
    </>,
);

/**
 * Settings: a cog, drawn as a ring with six teeth flicked off it rather than
 * a closed gear outline. A clean gear reads as an icon set; this reads as a
 * cog someone sketched in a margin.
 */
export const GearMark = mark(
    <>
        <circle cx="12" cy="12" r="3.3" />
        <path d="M12 2.8v2.6M12 18.6v2.6M4.9 5.1l1.9 1.8M17.2 17.1l1.9 1.8M2.8 12.1h2.6M18.6 11.9h2.6M4.9 18.9l1.9-1.8M17.2 6.9l1.9-1.8" />
        <circle cx="12" cy="12" r="7.3" strokeDasharray="2.4 3.4" />
    </>,
);

/** Notifications: a bell with the clapper left loose under it. */
export const BellMark = mark(
    <>
        <path d="M6.1 17.3c1-1.3 1.5-2.8 1.5-4.5v-2a4.5 4.5 0 0 1 8.9 0v2c0 1.7.5 3.2 1.5 4.5-4 .5-7.9.5-11.9 0z" />
        <path d="M10.3 20.1c.5.6 1 .9 1.7.9s1.2-.3 1.7-.9" />
        <path d="M12 4.3V2.6" />
    </>,
);

/** Reading level and age band: a slider pushed along its track. */
export const SliderMark = mark(
    <>
        <path d="M3.6 8.1c5.5-.4 11-.4 16.8-.1M3.6 16c5.5-.4 11-.4 16.8-.1" />
        <circle cx="9" cy="8" r="2.4" />
        <circle cx="15.6" cy="15.9" r="2.4" />
    </>,
);

/** Pointing on: one small chevron, for a breadcrumb or a row's tail. */
export const ChevronMark = mark(
    <path d="M9.4 5.6c2.3 2.2 4.4 4.3 6.4 6.5-2 2.2-4.1 4.3-6.4 6.4" />,
);

/**
 * A rule drawn rather than ruled: one wobbling line across the page. Use in
 * place of <hr> where a divider should look pulled by hand.
 */
export function Squiggle({ className, ...props }: React.ComponentProps<"svg">) {
    return (
        <svg
            viewBox="0 0 400 10"
            preserveAspectRatio="none"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden="true"
            focusable="false"
            className={className}
            {...props}
        >
            <path d="M2 6C34 2 52 8 86 5s52 4 86 1 52 5 86 2 52-4 86-2 50 3 52 2" />
        </svg>
    );
}

/**
 * A circle scribbled around something, the way you ring a word you mean.
 * Absolutely positioned by the caller over the thing it rings.
 */
export function RingMark({ className, ...props }: React.ComponentProps<"svg">) {
    return (
        <svg
            viewBox="0 0 200 80"
            preserveAspectRatio="none"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.4}
            strokeLinecap="round"
            aria-hidden="true"
            focusable="false"
            className={className}
            {...props}
        >
            <path d="M104 6C58 3 10 16 7 39s44 36 92 35 94-14 94-36S150 7 100 8" />
        </svg>
    );
}
