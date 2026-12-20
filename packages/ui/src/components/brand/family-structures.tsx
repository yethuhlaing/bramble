import type * as React from "react";

/**
 * Family Structure, drawn (W4).
 *
 * ADR 0001: a Child's family is never assumed to be a mother and a father.
 * These are six pictures of equal weight — none is pre-selected, none is drawn
 * larger or warmer than the others, and the order is not a ranking. A Guardian
 * points at the one that is true.
 *
 * Style contract (mascot.tsx): ink outlines, flat fills, rounded joins. The
 * viewBox here is 200×120 because a family is wider than it is tall.
 */

export const FAMILY_STRUCTURE_ILLUSTRATIONS = [
    "single_parent",
    "two_mums",
    "two_dads",
    "grandparent_raised",
    "foster",
    "blended",
] as const;

export type FamilyStructureIllustration =
    (typeof FAMILY_STRUCTURE_ILLUSTRATIONS)[number];

type FigureProps = {
    x: number;
    /** Grown-ups are taller than children; nothing else differs. */
    size: "adult" | "child";
    fill: string;
    hair: "short" | "long" | "grey";
};

function Figure({ x, size, fill, hair }: FigureProps) {
    const adult = size === "adult";
    const headY = adult ? 42 : 60;
    const headR = adult ? 15 : 12;
    const bodyTop = headY + headR + 2;
    const halfWidth = adult ? 20 : 16;
    const hairFill =
        hair === "grey" ? "var(--hair-grey)" : "var(--hair-dark-brown)";

    return (
        <g>
            {/* body */}
            <path
                d={`M${x - halfWidth} 112 Q${x - halfWidth + 2} ${bodyTop} ${x} ${bodyTop - 2} Q${x + halfWidth - 2} ${bodyTop} ${x + halfWidth} 112 Z`}
                fill={fill}
            />
            {/* head */}
            <circle cx={x} cy={headY} r={headR} fill="var(--paper)" />
            {/* hair */}
            {hair === "long" ? (
                <path
                    d={`M${x - headR} ${headY + 2} Q${x - headR - 3} ${headY + 22} ${x - headR + 2} ${headY + 26} L${x + headR - 2} ${headY + 26} Q${x + headR + 3} ${headY + 22} ${x + headR} ${headY + 2} Q${x + headR - 2} ${headY - headR} ${x} ${headY - headR} Q${x - headR + 2} ${headY - headR} ${x - headR} ${headY + 2} Z`}
                    fill={hairFill}
                />
            ) : (
                <path
                    d={`M${x - headR} ${headY} Q${x - headR + 1} ${headY - headR - 3} ${x} ${headY - headR - 3} Q${x + headR - 1} ${headY - headR - 3} ${x + headR} ${headY} Q${x + headR - 5} ${headY - 6} ${x} ${headY - 6} Q${x - headR + 5} ${headY - 6} ${x - headR} ${headY} Z`}
                    fill={hairFill}
                />
            )}
            {/* eyes + smile */}
            <circle
                cx={x - headR / 2.6}
                cy={headY + 2}
                r={2}
                fill="var(--ink)"
                stroke="none"
            />
            <circle
                cx={x + headR / 2.6}
                cy={headY + 2}
                r={2}
                fill="var(--ink)"
                stroke="none"
            />
            <path
                d={`M${x - 5} ${headY + 8} Q${x} ${headY + 12} ${x + 5} ${headY + 8}`}
                strokeWidth={3}
            />
        </g>
    );
}

const SAGE = "var(--sage)";
const INK2 = "var(--ink-2)";

const SCENES: Record<
    FamilyStructureIllustration,
    { label: string; figures: FigureProps[]; extra?: React.ReactNode }
> = {
    single_parent: {
        label: "One grown-up and their child",
        figures: [
            { x: 74, size: "adult", fill: SAGE, hair: "long" },
            { x: 124, size: "child", fill: INK2, hair: "short" },
        ],
    },
    two_mums: {
        label: "Two mums and their child",
        figures: [
            { x: 52, size: "adult", fill: SAGE, hair: "long" },
            { x: 100, size: "child", fill: SAGE, hair: "short" },
            { x: 148, size: "adult", fill: INK2, hair: "long" },
        ],
    },
    two_dads: {
        label: "Two dads and their child",
        figures: [
            { x: 52, size: "adult", fill: SAGE, hair: "short" },
            { x: 100, size: "child", fill: SAGE, hair: "long" },
            { x: 148, size: "adult", fill: INK2, hair: "short" },
        ],
    },
    grandparent_raised: {
        label: "A grandparent and their grandchild",
        figures: [
            { x: 74, size: "adult", fill: SAGE, hair: "grey" },
            { x: 124, size: "child", fill: SAGE, hair: "short" },
        ],
    },
    foster: {
        label: "A foster or adoptive home, drawn as a house with a heart",
        figures: [
            { x: 78, size: "adult", fill: INK2, hair: "short" },
            { x: 124, size: "child", fill: SAGE, hair: "long" },
        ],
        extra: (
            <g>
                <path
                    d="M158 112 V74 L176 58 L194 74 V112 Z"
                    fill="var(--canvas)"
                />
                <path
                    d="M176 96 q-7 -8 -1 -12 q5 -3 1 4 q4 -7 9 -4 q6 4 -1 12 q-4 4 -8 0 Z"
                    fill={SAGE}
                    strokeWidth={3}
                />
            </g>
        ),
    },
    blended: {
        label: "A blended family: grown-ups and more than one child",
        figures: [
            { x: 40, size: "adult", fill: SAGE, hair: "short" },
            { x: 80, size: "child", fill: SAGE, hair: "long" },
            { x: 118, size: "child", fill: INK2, hair: "short" },
            { x: 160, size: "adult", fill: SAGE, hair: "long" },
        ],
    },
};

/** The plain-language label each picture carries, for screen readers and copy. */
export function familyStructureLabel(
    structure: FamilyStructureIllustration,
): string {
    return SCENES[structure].label;
}

export function FamilyStructureScene({
    structure,
    ...props
}: React.ComponentProps<"svg"> & {
    structure: FamilyStructureIllustration;
}) {
    const scene = SCENES[structure];

    return (
        <svg
            viewBox="0 0 200 120"
            role="img"
            aria-label={scene.label}
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {scene.extra}
            {scene.figures.map((figure) => (
                <Figure key={figure.x} {...figure} />
            ))}
            {/* ground line, so everyone stands on the same floor */}
            <path d="M10 112 h180" strokeWidth={4} />
        </svg>
    );
}
