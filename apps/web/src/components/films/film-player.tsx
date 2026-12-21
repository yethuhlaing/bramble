"use client";

import { Tag } from "@bramble/ui/components/tag";

import { durationLabel, filmAspect } from "./format";
import type { MadeFilm } from "@/types/films";

/**
 * Watching a Film (ADR 0013): one `<video>`, sized to the Format it was
 * baked at, with the browser's own controls — a Guardian on the sofa needs
 * play, pause and the scrubber, and nothing of ours drawn over the picture.
 * The free tier's watermark note is the reader's "Free preview" stamp, in
 * words, because the mark is baked into the frames themselves.
 *
 * The URL is signed and short-lived; it is the page's, read per request.
 */
/**
 * How wide the frame may grow, so each Format fits a laptop screen without
 * scrolling: a tall Film stays phone-narrow, a square one a little wider,
 * a wide one as wide as the page.
 */
const FRAME_WIDTH: Record<MadeFilm["format"], string> = {
    portrait: "max-w-sm",
    square: "max-w-lg",
    landscape: "max-w-3xl",
};

export function FilmPlayer({
    film,
    url,
}: {
    /** A made Film, or anything played the same way: a Read-Along (SM8). */
    film: Pick<MadeFilm, "title" | "format" | "durationSeconds" | "watermark">;
    url: string | null;
}) {
    const title = film.title ?? "Untitled film";

    return (
        <figure className="flex w-full flex-col items-center gap-4">
            <div
                className={`relative w-full overflow-hidden rounded-[24px] bg-ink ${FRAME_WIDTH[film.format]}`}
                style={{ aspectRatio: filmAspect(film.format) }}
            >
                {url ? (
                    // No captions track: the words are on the frames themselves.
                    <video
                        controls
                        playsInline
                        preload="metadata"
                        src={url}
                        aria-label={title}
                        className="h-full w-full object-contain"
                    />
                ) : (
                    <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-[13px] text-white/80">
                        It is on the shelf but its link could not be made just
                        now. Try again in a moment.
                    </p>
                )}
            </div>
            <figcaption className="type-small flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-ink-3">
                <span>{durationLabel(film.durationSeconds)}</span>
                <span aria-hidden>·</span>
                <span>
                    {film.format === "portrait"
                        ? "Tall"
                        : film.format === "landscape"
                          ? "Wide"
                          : "Square"}
                </span>
                {film.watermark ? (
                    <>
                        <span aria-hidden>·</span>
                        <Tag>Free preview</Tag>
                    </>
                ) : null}
            </figcaption>
        </figure>
    );
}
