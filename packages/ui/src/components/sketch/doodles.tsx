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
