/**
 * A stand-in for a real photograph.
 *
 * The landing page is art-directed around real, in-action photos of kids
 * and parents (licensed shots, added later). Until those exist, every slot
 * is one of these: a coloured field with a camera doodle and the shot list
 * written on it, so swapping in the real image is a one-line change and the
 * layout never reflows.
 *
 * Swap by replacing <PlaceholderPhoto …/> with <Image …/> of the same
 * className (the radius/shape lives on the caller).
 */

const TONES = {
    coral: "bg-coral-soft text-coral",
    sage: "bg-sage-soft text-sage",
    sky: "bg-sky-soft text-sky",
    sun: "bg-sun-soft text-ink",
    cream: "bg-secondary text-ink-soft",
} as const;

export type PhotoTone = keyof typeof TONES;

function CameraDoodle({ className }: { className?: string }) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={className}
            aria-hidden
        >
            <path d="M4.2 7.8h3.1l1.5-2.2h6.4l1.5 2.2h3.1v11H4.2z" />
            <circle cx="12" cy="13" r="3.4" />
        </svg>
    );
}

export function PlaceholderPhoto({
    label,
    tone = "cream",
    className,
}: {
    /** The shot list: what photo goes here, e.g. "Girl mid-laugh, book overhead". */
    label: string;
    tone?: PhotoTone;
    className?: string;
}) {
    return (
        <div
            role="img"
            aria-label={`Photo placeholder: ${label}`}
            className={`flex flex-col items-center justify-center gap-2 overflow-hidden border border-dashed border-current/25 p-4 text-center ${TONES[tone]} ${className ?? ""}`}
        >
            <CameraDoodle className="size-8 opacity-70" />
            <p className="hand text-current/80 max-w-[16ch] text-base leading-snug">
                {label}
            </p>
        </div>
    );
}
