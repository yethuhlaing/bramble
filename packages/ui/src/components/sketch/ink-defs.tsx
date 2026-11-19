import type * as React from "react";

/**
 * The paper's SVG defs: the filters that make a rendered line look drawn.
 *
 * Render this once, near the top of the document. It paints nothing — it is
 * a zero-size <svg> holding filters that the `.ink-rough` / `.ink-rough-soft`
 * classes (globals.css) and any drawing can point at by id.
 *
 *   #ink-rough       a nib that wanders — for headline art and the wordmark
 *   #ink-rough-soft  the same hand, steadier — for icons and small marks
 *   #ink-hatch       the shading pass: diagonal pencil strokes, for fills
 *
 * Why a filter and not hand-wobbled path data: the wobble has to apply to
 * art we already have (the Child's character, the covers) without redrawing
 * any of it, and it has to stay consistent across every drawing in the
 * product. One filter does both. If this component is missing from the tree
 * the filters resolve to nothing and everything renders clean — a dull
 * fallback, never a broken one.
 */
export function InkDefs(props: React.ComponentProps<"svg">) {
    return (
        <svg
            aria-hidden="true"
            focusable="false"
            width="0"
            height="0"
            style={{ position: "absolute", pointerEvents: "none" }}
            {...props}
        >
            <defs>
                {/* The nib wanders. `scale` is in user units, so art drawn on
                    a 200-unit viewBox wobbles by about one line width. */}
                <filter
                    id="ink-rough"
                    x="-6%"
                    y="-6%"
                    width="112%"
                    height="112%"
                    filterUnits="objectBoundingBox"
                >
                    <feTurbulence
                        type="fractalNoise"
                        baseFrequency="0.038"
                        numOctaves={2}
                        seed={7}
                        result="noise"
                    />
                    <feDisplacementMap
                        in="SourceGraphic"
                        in2="noise"
                        scale={2.4}
                        xChannelSelector="R"
                        yChannelSelector="G"
                    />
                </filter>

                <filter
                    id="ink-rough-soft"
                    x="-5%"
                    y="-5%"
                    width="110%"
                    height="110%"
                    filterUnits="objectBoundingBox"
                >
                    <feTurbulence
                        type="fractalNoise"
                        baseFrequency="0.055"
                        numOctaves={2}
                        seed={3}
                        result="noise"
                    />
                    <feDisplacementMap
                        in="SourceGraphic"
                        in2="noise"
                        scale={1.1}
                        xChannelSelector="R"
                        yChannelSelector="G"
                    />
                </filter>

                {/* Pencil shading. Fill a shape with this instead of a flat
                    tint when it wants weight without colour. */}
                <pattern
                    id="ink-hatch"
                    width="6"
                    height="6"
                    patternUnits="userSpaceOnUse"
                    patternTransform="rotate(38)"
                >
                    <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="6"
                        stroke="var(--ink)"
                        strokeWidth="1"
                        opacity="0.33"
                    />
                </pattern>
            </defs>
        </svg>
    );
}

export default InkDefs;
