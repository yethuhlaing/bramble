import type * as React from "react";

/**
 * Pip, the round fox cub — the product mascot (decided in W1).
 * Style contract for all brand art: ink outlines (stroke var(--ink),
 * width 4 on a 200-unit viewBox), flat fills from the brand palette
 * (--coral, --coral-soft, --cream, --paper, --sage, --sky), rounded
 * caps and joins. Keep the same line weight everywhere.
 */
export function Mascot(props: React.ComponentProps<"svg">) {
    return (
        <svg
            viewBox="0 0 200 200"
            role="img"
            aria-label="Pip the fox cub"
            fill="none"
            stroke="var(--ink)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...props}
        >
            {/* tail */}
            <path
                d="M140 160 Q186 156 176 114 Q198 158 154 176 Z"
                fill="var(--coral)"
            />
            <path d="M176 114 Q186 134 172 146" fill="var(--cream)" stroke="none" />
            {/* body */}
            <ellipse cx="100" cy="140" rx="46" ry="38" fill="var(--coral)" />
            {/* belly */}
            <ellipse
                cx="100"
                cy="148"
                rx="26"
                ry="22"
                fill="var(--cream)"
                stroke="none"
            />
            {/* ears */}
            <path d="M64 58 L50 16 L94 40 Z" fill="var(--coral)" />
            <path d="M136 58 L150 16 L106 40 Z" fill="var(--coral)" />
            <path d="M68 48 L61 28 L83 40 Z" fill="var(--coral-soft)" stroke="none" />
            <path
                d="M132 48 L139 28 L117 40 Z"
                fill="var(--coral-soft)"
                stroke="none"
            />
            {/* head */}
            <circle cx="100" cy="86" r="46" fill="var(--coral)" />
            {/* muzzle */}
            <ellipse
                cx="100"
                cy="102"
                rx="28"
                ry="20"
                fill="var(--cream)"
                stroke="none"
            />
            {/* blush */}
            <circle cx="66" cy="98" r="7" fill="var(--coral-soft)" stroke="none" />
            <circle cx="134" cy="98" r="7" fill="var(--coral-soft)" stroke="none" />
            {/* eyes */}
            <circle cx="82" cy="82" r="5" fill="var(--ink)" stroke="none" />
            <circle cx="118" cy="82" r="5" fill="var(--ink)" stroke="none" />
            <circle cx="84" cy="80" r="1.6" fill="var(--paper)" stroke="none" />
            <circle cx="120" cy="80" r="1.6" fill="var(--paper)" stroke="none" />
            {/* nose + smile */}
            <path d="M95 96 Q100 92 105 96 Q100 102 95 96 Z" fill="var(--ink)" />
            <path d="M90 108 Q100 116 110 108" />
            {/* front paws */}
            <ellipse cx="82" cy="172" rx="12" ry="8" fill="var(--coral)" />
            <ellipse cx="118" cy="172" rx="12" ry="8" fill="var(--coral)" />
        </svg>
    );
}
