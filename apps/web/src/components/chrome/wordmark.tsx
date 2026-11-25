/**
 * Bramble, set in the storybook serif with the orange crayon full stop.
 *
 * Plain text rather than a logo SVG so it stays selectable, searchable and
 * legible at any size — the brand is the face and the dot, nothing else.
 */
export function Wordmark({ className }: { className?: string }) {
    return (
        <span
            className={`font-display inline-block font-bold leading-none tracking-tight ${className ?? ""}`}
        >
            Bramble<span className="text-coral">.</span>
        </span>
    );
}
