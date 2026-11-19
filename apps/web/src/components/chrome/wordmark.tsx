import { Squiggle } from "@bramble/ui/components/sketch/doodles";

/**
 * BRAMBLE, stamped.
 *
 * The wordmark is the display face pressed onto the page and roughened by
 * the ink filter, with a scratch of marker under it. It is set in plain text
 * rather than a logo SVG so it stays selectable, searchable and legible at
 * any size — the drawing is all filter and underline.
 */
export function Wordmark({
    className,
    underline = true,
}: {
    className?: string;
    underline?: boolean;
}) {
    return (
        <span className={`relative inline-block ${className ?? ""}`}>
            <span className="font-display ink-rough-soft block text-[1.35em] leading-none tracking-[-0.035em] uppercase">
                Bramble
            </span>
            {underline ? (
                <Squiggle className="text-coral absolute -bottom-[0.28em] left-0 h-[0.3em] w-full" />
            ) : null}
        </span>
    );
}
