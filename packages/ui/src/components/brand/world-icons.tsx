import type * as React from "react";

/**
 * The small drawn things in a Child's world (W4): pets and comfort objects.
 *
 * They exist so the builder can ask "who else lives with you?" with pictures
 * instead of a text field. Same style contract as the mascot: ink outlines,
 * stroke width 4 on a 200-unit viewBox, flat fills from the brand palette.
 */

export const PET_ICONS = [
    "dog",
    "cat",
    "rabbit",
    "bird",
    "fish",
    "hamster",
] as const;

export const COMFORT_ICONS = [
    "teddy",
    "blanket",
    "pillow",
    "toy_car",
    "dinosaur",
    "storybook",
] as const;

export type PetIcon = (typeof PET_ICONS)[number];
export type ComfortIcon = (typeof COMFORT_ICONS)[number];
export type WorldIconName = PetIcon | ComfortIcon;

const SAG = "var(--sage)";
const INK2 = "var(--ink-2)";
const CRM = "var(--canvas)";

const DRAWINGS: Record<WorldIconName, { label: string; art: React.ReactNode }> =
    {
        dog: {
            label: "A dog",
            art: (
                <>
                    <path d="M58 70 L48 30 L86 52 Z" fill={SAG} />
                    <path d="M142 70 L152 30 L114 52 Z" fill={SAG} />
                    <ellipse cx="100" cy="104" rx="52" ry="46" fill={SAG} />
                    <ellipse
                        cx="100"
                        cy="122"
                        rx="26"
                        ry="20"
                        fill={CRM}
                        stroke="none"
                    />
                    <circle
                        cx="82"
                        cy="96"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <circle
                        cx="118"
                        cy="96"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <ellipse
                        cx="100"
                        cy="114"
                        rx="8"
                        ry="6"
                        fill="var(--ink)"
                    />
                    <path d="M100 120 v8 M88 134 Q100 142 112 134" />
                </>
            ),
        },
        cat: {
            label: "A cat",
            art: (
                <>
                    <path d="M56 66 L52 24 L90 48 Z" fill={SAG} />
                    <path d="M144 66 L148 24 L110 48 Z" fill={SAG} />
                    <circle cx="100" cy="106" r="48" fill={SAG} />
                    <path d="M86 96 v10 M114 96 v10" strokeWidth={5} />
                    <path d="M94 118 q6 6 12 0" />
                    <path
                        d="M46 112 h-22 M46 124 h-20 M154 112 h22 M154 124 h20"
                        strokeWidth={3}
                    />
                </>
            ),
        },
        rabbit: {
            label: "A rabbit",
            art: (
                <>
                    <ellipse cx="80" cy="46" rx="13" ry="34" fill={CRM} />
                    <ellipse cx="120" cy="46" rx="13" ry="34" fill={CRM} />
                    <circle cx="100" cy="116" r="44" fill={CRM} />
                    <circle
                        cx="86"
                        cy="108"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <circle
                        cx="114"
                        cy="108"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <path d="M100 122 q-6 6 -12 2 M100 122 q6 6 12 2" />
                    <ellipse
                        cx="100"
                        cy="120"
                        rx="6"
                        ry="4"
                        fill={SAG}
                        stroke="none"
                    />
                </>
            ),
        },
        bird: {
            label: "A bird",
            art: (
                <>
                    <ellipse cx="96" cy="108" rx="44" ry="40" fill={INK2} />
                    <path
                        d="M96 108 q28 -18 46 4 q-22 16 -46 -4 Z"
                        fill="var(--canvas-deep)"
                    />
                    <circle
                        cx="80"
                        cy="94"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <path d="M58 100 L36 110 L58 118 Z" fill={SAG} />
                    <path d="M106 146 v16 M86 146 v16" strokeWidth={5} />
                </>
            ),
        },
        fish: {
            label: "A fish",
            art: (
                <>
                    <ellipse cx="92" cy="100" rx="52" ry="36" fill={INK2} />
                    <path
                        d="M144 100 L182 72 V128 Z"
                        fill="var(--canvas-deep)"
                    />
                    <circle
                        cx="64"
                        cy="92"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <path d="M92 70 q12 -16 26 -4" strokeWidth={3} />
                    <path d="M100 118 q14 10 28 2" strokeWidth={3} />
                </>
            ),
        },
        hamster: {
            label: "A hamster",
            art: (
                <>
                    <circle cx="68" cy="60" r="14" fill={SAG} />
                    <circle cx="132" cy="60" r="14" fill={SAG} />
                    <ellipse cx="100" cy="112" rx="50" ry="42" fill={SAG} />
                    <ellipse
                        cx="100"
                        cy="124"
                        rx="24"
                        ry="16"
                        fill={CRM}
                        stroke="none"
                    />
                    <circle
                        cx="84"
                        cy="102"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <circle
                        cx="116"
                        cy="102"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <ellipse
                        cx="100"
                        cy="118"
                        rx="6"
                        ry="4"
                        fill="var(--ink)"
                    />
                </>
            ),
        },
        teddy: {
            label: "A teddy bear",
            art: (
                <>
                    <circle cx="62" cy="54" r="18" fill={SAG} />
                    <circle cx="138" cy="54" r="18" fill={SAG} />
                    <circle cx="100" cy="76" r="36" fill={SAG} />
                    <ellipse cx="100" cy="146" rx="42" ry="34" fill={SAG} />
                    <ellipse
                        cx="100"
                        cy="84"
                        rx="18"
                        ry="13"
                        fill={CRM}
                        stroke="none"
                    />
                    <circle
                        cx="88"
                        cy="70"
                        r="4.5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <circle
                        cx="112"
                        cy="70"
                        r="4.5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <ellipse cx="100" cy="80" rx="6" ry="4" fill="var(--ink)" />
                </>
            ),
        },
        blanket: {
            label: "A blanket",
            art: (
                <>
                    <path
                        d="M28 60 h144 v76 q-36 18 -72 0 q-36 -18 -72 0 Z"
                        fill={SAG}
                    />
                    <path d="M28 88 h144 M28 112 h144" strokeWidth={3} />
                    <path d="M76 60 v62 M124 60 v62" strokeWidth={3} />
                </>
            ),
        },
        pillow: {
            label: "A pillow",
            art: (
                <>
                    <path
                        d="M38 62 q62 -10 124 0 q10 50 0 86 q-62 10 -124 0 q-10 -36 0 -86 Z"
                        fill="var(--canvas-deep)"
                    />
                    <path d="M60 84 q40 -6 80 0" strokeWidth={3} />
                </>
            ),
        },
        toy_car: {
            label: "A toy car",
            art: (
                <>
                    <path
                        d="M24 128 v-24 h22 l20 -26 h56 l16 26 h38 v24 Z"
                        fill={SAG}
                    />
                    <path d="M74 104 h30 v-20 h-14 Z" fill={CRM} />
                    <circle cx="64" cy="140" r="18" fill={CRM} />
                    <circle cx="142" cy="140" r="18" fill={CRM} />
                </>
            ),
        },
        dinosaur: {
            label: "A toy dinosaur",
            art: (
                <>
                    <path
                        d="M24 140 q6 -46 44 -52 q10 -30 40 -26 q28 4 28 32 q0 16 -12 24 l14 22 Z"
                        fill={SAG}
                    />
                    <path
                        d="M60 90 l10 -16 l10 16 l12 -18 l10 18"
                        strokeWidth={3}
                    />
                    <circle
                        cx="116"
                        cy="76"
                        r="5"
                        fill="var(--ink)"
                        stroke="none"
                    />
                    <path d="M62 140 v18 M112 140 v18" strokeWidth={5} />
                </>
            ),
        },
        storybook: {
            label: "A storybook",
            art: (
                <>
                    <path
                        d="M26 52 q36 -12 74 8 v88 q-38 -20 -74 -8 Z"
                        fill={CRM}
                    />
                    <path
                        d="M174 52 q-36 -12 -74 8 v88 q38 -20 74 -8 Z"
                        fill="var(--paper)"
                    />
                    <path
                        d="M44 80 q24 -6 42 6 M44 102 q24 -6 42 6"
                        strokeWidth={3}
                    />
                    <path
                        d="M156 80 q-24 -6 -42 6 M156 102 q-24 -6 -42 6"
                        strokeWidth={3}
                    />
                </>
            ),
        },
    };

/** The plain words under each picture. */
export function worldIconLabel(name: WorldIconName): string {
    return DRAWINGS[name].label;
}

export function WorldIcon({
    name,
    ...props
}: React.ComponentProps<"svg"> & { name: WorldIconName }) {
    const drawing = DRAWINGS[name];

    return (
        <svg
            viewBox="0 0 200 200"
            role="img"
            aria-label={drawing.label}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {drawing.art}
        </svg>
    );
}
