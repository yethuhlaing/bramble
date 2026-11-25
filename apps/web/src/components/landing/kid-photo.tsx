import Image from "next/image";

/**
 * A real photo slot on the landing page.
 *
 * The shots (public/kids/kid-*.png) are transparent cutouts — the studio
 * white has been keyed out — so the slot paints no box of its own. Instead
 * it can paint a crayon-coloured *field*: a flat shape sitting behind the
 * child, smaller than the photo, so the head, hair and feet spill past its
 * edges. That overflow is the whole effect — it reads as a cut-out child
 * standing on a colour, not a photo in a frame.
 *
 * Nothing here clips: the wrapper is deliberately `overflow-visible` so the
 * cutout can break out of its field and out of the grid cell.
 *
 * - `className` sizes and shapes the slot (aspect, max width).
 * - `field` is the colour, radius and inset of the shape behind. Omit it
 *   and the child simply stands on whatever is already behind the slot —
 *   right when the surface is already coloured, like a feature tile.
 */
export function KidPhoto({
    src,
    alt,
    field,
    className,
    imgClassName,
    preload = false,
    sizes = "(max-width: 640px) 50vw, 320px",
}: {
    src: string;
    alt: string;
    /** Positioning + colour classes for the crayon field behind the child. */
    field?: string;
    className?: string;
    /** Per-photo framing tweaks, e.g. a different object-position. */
    imgClassName?: string;
    /** True for above-the-fold slots (the hero pair). */
    preload?: boolean;
    sizes?: string;
}) {
    return (
        <div className={`relative ${className ?? ""}`}>
            {field ? <div aria-hidden className={`absolute ${field}`} /> : null}
            <Image
                src={src}
                alt={alt}
                fill
                preload={preload}
                sizes={sizes}
                className={`object-contain object-bottom ${imgClassName ?? ""}`}
            />
        </div>
    );
}
