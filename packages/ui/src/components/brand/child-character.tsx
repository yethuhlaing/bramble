import type * as React from "react";

/**
 * The live character preview for the profile builder (W4).
 *
 * This is the Child as the builder draws them *while the Guardian chooses* —
 * not the Character Sheet, which is generated later from the same declared
 * traits. ADR 0005: there is no photograph anywhere in this pipeline, so every
 * feature below comes from a trait the Guardian picked.
 *
 * Style contract (mascot.tsx): ink outlines `var(--ink)`, stroke width 4 on a
 * 200-unit viewBox, flat fills, round caps and joins.
 *
 * Colours arrive as CSS colour strings (the `--skin-*` / `--hair-*` / `--eye-*`
 * tokens), so the caller owns the palette and this file owns the drawing.
 */

export const HAIR_TEXTURES = ["straight", "wavy", "curly", "coily"] as const;
export const HAIR_LENGTHS = ["none", "short", "shoulder", "long"] as const;

export type HairTexture = (typeof HAIR_TEXTURES)[number];
export type HairLength = (typeof HAIR_LENGTHS)[number];

export type ChildCharacterTraits = {
    skinColour?: string;
    hairColour?: string;
    eyeColour?: string;
    hairTexture?: HairTexture;
    hairLength?: HairLength;
    glasses?: boolean;
    freckles?: boolean;
    wheelchair?: boolean;
    hearingAid?: boolean;
    prosthetic?: boolean;
    birthmark?: boolean;
    feedingTube?: boolean;
};

/** The top of the hair, by texture. Same silhouette, different edge. */
const HAIR_TOP: Record<HairTexture, string> = {
    straight:
        "M50 86 Q52 30 100 30 Q148 30 150 86 Q140 60 100 60 Q60 60 50 86 Z",
    wavy: "M50 86 Q46 46 66 36 Q80 48 100 38 Q120 48 134 36 Q154 46 150 86 Q140 60 100 60 Q60 60 50 86 Z",
    curly: "M52 84 Q38 66 54 54 Q54 34 76 36 Q88 24 110 32 Q132 24 142 42 Q162 52 148 84 Q138 58 100 58 Q62 58 52 84 Z",
    coily: "M50 84 Q34 56 56 42 Q72 22 100 26 Q128 22 144 42 Q166 56 150 84 Q140 52 100 52 Q60 52 50 84 Z",
};

/** The hair that falls behind the head, by length. */
const HAIR_BACK: Record<HairLength, string | null> = {
    none: null,
    short: null,
    shoulder: "M48 80 Q36 120 46 150 L154 150 Q164 120 152 80 Z",
    long: "M46 80 Q30 140 42 186 L158 186 Q170 140 154 80 Z",
};

export function ChildCharacter({
    skinColour = "var(--skin-light)",
    hairColour = "var(--hair-brown)",
    eyeColour = "var(--eye-brown)",
    hairTexture = "wavy",
    hairLength = "short",
    glasses = false,
    freckles = false,
    wheelchair = false,
    hearingAid = false,
    prosthetic = false,
    birthmark = false,
    feedingTube = false,
    ...props
}: React.ComponentProps<"svg"> & ChildCharacterTraits) {
    const backHair = HAIR_BACK[hairLength];
    const hasHair = hairLength !== "none";

    return (
        <svg
            viewBox="0 0 200 200"
            role="img"
            aria-label="A drawn preview of this child's character"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {/* wheelchair sits behind everything, so the Child is in front of it */}
            {wheelchair ? (
                <g>
                    <circle cx="54" cy="168" r="26" fill="var(--paper)" />
                    <circle cx="146" cy="168" r="26" fill="var(--paper)" />
                    <circle
                        cx="54"
                        cy="168"
                        r="9"
                        fill="var(--canvas-deep)"
                        strokeWidth={3}
                    />
                    <circle
                        cx="146"
                        cy="168"
                        r="9"
                        fill="var(--canvas-deep)"
                        strokeWidth={3}
                    />
                    <path d="M40 142 h120" strokeWidth={5} />
                    <path d="M166 150 v-44" strokeWidth={5} />
                </g>
            ) : null}

            {backHair && hasHair ? (
                <path d={backHair} fill={hairColour} />
            ) : null}

            {/* shoulders */}
            <path
                d="M46 200 Q48 152 100 144 Q152 152 154 200 Z"
                fill="var(--sage-soft)"
            />
            <path d="M100 144 v26" strokeWidth={3} />

            {prosthetic ? (
                <g>
                    {/* drawn with pride, on the outside of the sleeve */}
                    <path
                        d="M56 198 Q46 176 54 158"
                        stroke="var(--ink)"
                        strokeWidth={16}
                    />
                    <path
                        d="M56 198 Q46 176 54 158"
                        stroke="var(--ink-2)"
                        strokeWidth={10}
                    />
                    <path d="M49 180 h12" strokeWidth={3} />
                </g>
            ) : null}

            {/* head */}
            <circle cx="100" cy="88" r="48" fill={skinColour} />

            {hearingAid ? (
                <g>
                    <path
                        d="M146 84 q10 2 8 14 q-2 10 -10 10"
                        stroke="var(--ink)"
                        strokeWidth={4}
                        fill="var(--sage)"
                    />
                    <circle
                        cx="150"
                        cy="100"
                        r="4"
                        fill="var(--sage)"
                        strokeWidth={3}
                    />
                </g>
            ) : null}

            {hasHair ? (
                <path d={HAIR_TOP[hairTexture]} fill={hairColour} />
            ) : null}

            {/* blush */}
            <circle
                cx="70"
                cy="103"
                r="7"
                fill="var(--sage-soft)"
                stroke="none"
            />
            <circle
                cx="130"
                cy="103"
                r="7"
                fill="var(--sage-soft)"
                stroke="none"
            />

            {birthmark ? (
                <path
                    d="M132 82 q10 -6 14 4 q4 10 -6 12 q-12 2 -8 -16 Z"
                    fill="var(--sage)"
                    stroke="none"
                    opacity={0.55}
                />
            ) : null}

            {freckles ? (
                <g fill="var(--ink)" stroke="none" opacity={0.45}>
                    <circle cx="78" cy="98" r="2" />
                    <circle cx="86" cy="104" r="2" />
                    <circle cx="70" cy="93" r="2" />
                    <circle cx="122" cy="98" r="2" />
                    <circle cx="114" cy="104" r="2" />
                    <circle cx="130" cy="93" r="2" />
                </g>
            ) : null}

            {/* eyes */}
            <circle cx="84" cy="90" r="7" fill={eyeColour} strokeWidth={3} />
            <circle cx="116" cy="90" r="7" fill={eyeColour} strokeWidth={3} />
            <circle cx="84" cy="90" r="2.6" fill="var(--ink)" stroke="none" />
            <circle cx="116" cy="90" r="2.6" fill="var(--ink)" stroke="none" />
            <circle cx="86" cy="87" r="1.6" fill="var(--paper)" stroke="none" />
            <circle
                cx="118"
                cy="87"
                r="1.6"
                fill="var(--paper)"
                stroke="none"
            />

            {glasses ? (
                <g strokeWidth={4}>
                    <circle
                        cx="84"
                        cy="90"
                        r="16"
                        fill="var(--paper)"
                        opacity={0.35}
                    />
                    <circle
                        cx="116"
                        cy="90"
                        r="16"
                        fill="var(--paper)"
                        opacity={0.35}
                    />
                    {/* bridge */}
                    <path d="M98 86 q2 -3 4 0" />
                    {/* temples */}
                    <path d="M68 86 L56 82" />
                    <path d="M132 86 L144 82" />
                </g>
            ) : null}

            {/* smile */}
            <path d="M86 115 Q100 126 114 115" />

            {feedingTube ? (
                <g>
                    <rect
                        x="118"
                        y="112"
                        width="16"
                        height="11"
                        rx="3"
                        fill="var(--paper)"
                        strokeWidth={3}
                    />
                    <path
                        d="M134 118 q16 6 14 26"
                        stroke="var(--ink-2)"
                        strokeWidth={5}
                    />
                </g>
            ) : null}
        </svg>
    );
}
