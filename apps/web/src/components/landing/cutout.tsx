import Image from "next/image";

/**
 * A child cutout standing in a field. Always `fill`: the parent sets the
 * box and the anchor, the picture stands on its bottom edge inside it.
 * Decorative, so the alt is empty.
 */
export function Cutout({
    n,
    className,
    priority = false,
    sizes = "(min-width: 768px) 30vw, 60vw",
}: {
    /** 1–9: which of the kids in `public/kids`. */
    n: number;
    className?: string;
    priority?: boolean;
    sizes?: string;
}) {
    return (
        <Image
            src={`/kids/kid-${n}.png`}
            alt=""
            fill
            priority={priority}
            sizes={sizes}
            className={`object-contain object-bottom ${className ?? ""}`}
        />
    );
}
