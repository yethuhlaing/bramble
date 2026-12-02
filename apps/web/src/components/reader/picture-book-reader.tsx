"use client";

import type { Format } from "@bramble/story";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { READER_TEXT_SIZES, useReaderTextSize } from "./text-size";

/**
 * The picture-book reader (W5, reused by W6).
 *
 * One component for every place a Story or a Book is read: the Guardian's
 * Preview before Finalise (W5, fed by `story.get`) and the Library reader
 * (W6, fed by `edition.web`). Both routers return the same shape — pages in
 * reading order, each with text and a short-lived signed art URL — so this
 * takes that shape and nothing router-specific.
 *
 * It is a reader, not an editor. Everything a surface wants to *do* to a page
 * arrives through `pageAction`, rendered inside the page it belongs to; there
 * is no toolbar and no chrome of its own. A surface that passes nothing gets
 * a plain book.
 */

/** One leaf of the book, as both `story.get` and `edition.web` return it. */
export type ReaderPage = {
    pageNumber: number;
    text: string;
    /** Signed, short-lived. Null while the art is still being drawn. */
    artUrl: string | null;
};

/** The page's shape, as CSS. The art was drawn at exactly this ratio. */
const ASPECT: Record<Format, string> = {
    portrait: "3 / 4",
    landscape: "4 / 3",
    square: "1 / 1",
};

export type PictureBookReaderProps = {
    title: string | null;
    coverUrl: string | null;
    /**
     * The Format the Book was drawn in (ADR 0012). The page is laid out at
     * exactly that ratio, so the Text Well the illustrator left is where the
     * words land. A Book from before Formats is portrait.
     */
    format?: Format;
    /** Printed on the cover sheet, under the title. */
    dedication?: string | null;
    pages: ReaderPage[];
    /** Free tier Editions are stamped (ADR 0004). */
    watermark?: boolean;
    /**
     * Affordances for the page currently open — W5 passes edit and
     * regenerate here (S10), W6 passes nothing. Rendered within the page, so
     * a control can never appear on a page it does not act on.
     */
    pageAction?: (page: ReaderPage) => React.ReactNode;
    /**
     * A closing leaf after the last page: W5's Finalise moment, W6's reread
     * invitation. The book has no closing leaf when this is omitted.
     */
    closing?: React.ReactNode;
    /** Which leaf opens first. 0 is the cover. */
    initialLeaf?: number;
    onLeafChange?: (leaf: number) => void;
    className?: string;
};

/** What `leaf` points at: the cover, one Page, or the closing leaf. */
type Leaf =
    | { kind: "cover" }
    | { kind: "page"; page: ReaderPage }
    | { kind: "closing" };

export function PictureBookReader({
    title,
    coverUrl,
    format = "portrait",
    dedication,
    pages,
    watermark = false,
    pageAction,
    closing,
    initialLeaf = 0,
    onLeafChange,
    className,
}: PictureBookReaderProps) {
    const leaves: Leaf[] = [
        { kind: "cover" },
        ...pages.map((page): Leaf => ({ kind: "page", page })),
        ...(closing ? [{ kind: "closing" } as Leaf] : []),
    ];
    const last = leaves.length - 1;

    const [leaf, setLeaf] = useState(() =>
        Math.min(Math.max(initialLeaf, 0), last),
    );
    /** Which way the last turn went, so the incoming page slides in from it. */
    const [turn, setTurn] = useState<"forward" | "back">("forward");
    const labelId = useId();

    const go = useCallback(
        (next: number) => {
            const clamped = Math.min(Math.max(next, 0), last);
            setLeaf((current) => {
                if (clamped === current) return current;
                setTurn(clamped > current ? "forward" : "back");
                onLeafChange?.(clamped);
                return clamped;
            });
        },
        [last, onLeafChange],
    );

    // A Page can disappear under the reader (a Story regenerating, say).
    useEffect(() => {
        setLeaf((current) => Math.min(current, last));
    }, [last]);

    const surface = useRef<HTMLDivElement>(null);

    // Arrow keys turn pages, as in any reader. Scoped to the book: a global
    // listener would hijack arrows inside the edit textarea W5 tucks into a
    // page.
    const onKeyDown = (event: React.KeyboardEvent) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "ArrowRight") {
            event.preventDefault();
            go(leaf + 1);
        } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            go(leaf - 1);
        }
    };

    // Swipe: the whole point of a phone reader. Pointer events only, so it
    // costs one listener and works for mouse drags too.
    const swipeFrom = useRef<{ x: number; y: number } | null>(null);
    const onPointerDown = (event: React.PointerEvent) => {
        swipeFrom.current = { x: event.clientX, y: event.clientY };
    };
    const onPointerUp = (event: React.PointerEvent) => {
        const from = swipeFrom.current;
        swipeFrom.current = null;
        if (!from) return;
        const dx = event.clientX - from.x;
        const dy = event.clientY - from.y;
        if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy)) return;
        go(dx < 0 ? leaf + 1 : leaf - 1);
    };

    const current = leaves[leaf] ?? leaves[0];

    // The reader's own type scale, set once on the surface. Everything the
    // story is written in is sized in `em` against it, so one number moves
    // the words at every breakpoint without flattening the breakpoints.
    const [textSize] = useReaderTextSize();

    return (
        <div
            ref={surface}
            style={{ fontSize: `${READER_TEXT_SIZES[textSize]}rem` }}
            role="group"
            aria-roledescription="book"
            aria-labelledby={labelId}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            className={`relative flex h-full min-h-0 w-full flex-1 touch-pan-y flex-col overflow-hidden bg-cream outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${className ?? ""}`}
        >
            <span id={labelId} className="sr-only">
                {title ?? "Untitled story"}
            </span>

            {/*
                Keyed on the leaf so React remounts it: the turn animation is
                an enter animation, and a reused node would never replay it.
            */}
            <div
                key={leaf}
                className={`flex min-h-0 flex-1 flex-col motion-safe:animate-in motion-safe:duration-base motion-safe:ease-gentle ${
                    turn === "forward"
                        ? "motion-safe:slide-in-from-right-8"
                        : "motion-safe:slide-in-from-left-8"
                } motion-safe:fade-in`}
            >
                {current?.kind === "cover" ? (
                    <CoverLeaf
                        title={title}
                        coverUrl={coverUrl}
                        dedication={dedication}
                        format={format}
                    />
                ) : current?.kind === "closing" ? (
                    <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-5 py-10">
                        {closing}
                    </div>
                ) : current ? (
                    <PageLeaf
                        page={current.page}
                        total={pages.length}
                        format={format}
                        action={pageAction?.(current.page)}
                    />
                ) : null}
            </div>

            {watermark ? (
                <span
                    aria-hidden
                    className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 rounded-full border-2 border-ink/20 px-4 py-1 font-semibold text-xs tracking-widest text-ink/30 uppercase"
                >
                    Free preview
                </span>
            ) : null}

            <Turner
                leaf={leaf}
                last={last}
                leaves={leaves}
                total={pages.length}
                onGo={go}
            />
        </div>
    );
}

/* ------------------------------------------------------------------- leaves */

/**
 * One leaf's frame: the page at its Format's ratio, as large as the reader
 * allows, centred on a dark table. The art fills it edge to edge and the
 * words sit over the Text Well — the quiet band the illustrator leaves at
 * the bottom of every picture (at the top of the Cover) — on a soft paper
 * scrim, so they read whatever the picture did there (ADR 0012).
 */
function Sheet({
    format,
    children,
}: {
    format: Format;
    children: React.ReactNode;
}) {
    return (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-ink/92 sm:p-4">
            <div
                className="relative h-full max-h-full w-auto max-w-full overflow-hidden bg-secondary shadow-[0_24px_60px_-24px_rgba(0,0,0,0.6)] sm:rounded-2xl"
                style={{ aspectRatio: ASPECT[format] }}
            >
                {children}
            </div>
        </div>
    );
}

/** The Text Well's scrim: paper fading into the picture. */
const WELL_SCRIM_BOTTOM =
    "pointer-events-none absolute inset-x-0 bottom-0 h-[36%] bg-gradient-to-t from-paper via-paper/85 to-transparent";
const WELL_SCRIM_TOP =
    "pointer-events-none absolute inset-x-0 top-0 h-[36%] bg-gradient-to-b from-paper via-paper/85 to-transparent";

function CoverLeaf({
    title,
    coverUrl,
    dedication,
    format,
}: {
    title: string | null;
    coverUrl: string | null;
    dedication?: string | null;
    format: Format;
}) {
    return (
        <Sheet format={format}>
            <Art
                url={coverUrl}
                alt=""
                className="absolute inset-0"
                fallback="cover"
            />
            <div className={WELL_SCRIM_TOP} />
            {/* The title over the Cover's Text Well, which is at the top. */}
            <div className="absolute inset-x-0 top-0 flex h-[30%] flex-col items-center justify-center gap-2 px-6 text-center">
                <h1 className="text-balance font-story text-[1.75em] leading-tight text-ink sm:text-[2.25em]">
                    {title ?? "An untitled story"}
                </h1>
                {dedication ? (
                    <p className="max-w-md text-balance text-[0.9em] text-ink/75">
                        {dedication}
                    </p>
                ) : null}
            </div>
        </Sheet>
    );
}

function PageLeaf({
    page,
    total,
    format,
    action,
}: {
    page: ReaderPage;
    total: number;
    format: Format;
    action?: React.ReactNode;
}) {
    return (
        <Sheet format={format}>
            <Art
                url={page.artUrl}
                alt=""
                className="absolute inset-0"
                fallback="page"
            />
            <div className={WELL_SCRIM_BOTTOM} />
            {/*
                The words, over the Text Well. `em`, not `rem`: these multiply
                the surface's scale, which is what the text-size setting
                moves. pb keeps them clear of the dot row below.
            */}
            <div className="absolute inset-x-0 bottom-0 flex h-[30%] flex-col px-6 pt-2 pb-10 sm:px-10">
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                    <div className="m-auto flex w-full flex-col gap-3">
                        <p className="font-story text-[1.05em] leading-snug text-balance text-ink sm:text-[1.3em] lg:text-[1.5em]">
                            {page.text}
                        </p>
                        {action ? <div>{action}</div> : null}
                    </div>
                </div>
            </div>
            <span className="absolute bottom-2 left-1/2 -translate-x-1/2 text-xs text-ink/55">
                {page.pageNumber} of {total}
            </span>
        </Sheet>
    );
}

/**
 * A page's art, or the paper it will be printed on. A null URL is an ordinary
 * state (the illustration is still being drawn, or a retry is in flight), so
 * it gets a drawn-looking placeholder rather than a broken image.
 *
 * Plain `<img>`, not `next/image`: these are short-lived signed R2 URLs on a
 * host that changes, and `images.remotePatterns` cannot enumerate them.
 */
function Art({
    url,
    alt,
    className,
    fallback,
}: {
    url: string | null;
    alt: string;
    className?: string;
    fallback: "cover" | "page";
}) {
    if (!url) {
        return (
            <div
                className={`${className ?? ""} flex items-center justify-center bg-secondary`}
            >
                <span className="font-semibold text-sm text-muted-foreground">
                    {fallback === "cover"
                        ? "The cover is still being drawn"
                        : "This picture is still being drawn"}
                </span>
            </div>
        );
    }
    return (
        <img
            src={url}
            alt={alt}
            className={`${className ?? ""} h-full w-full object-cover`}
        />
    );
}

/* -------------------------------------------------------------------- turns */

/**
 * The page turns. Two big edge targets on a phone (thumb-reachable, either
 * hand) and a dot row that is also a jump control.
 */
function Turner({
    leaf,
    last,
    leaves,
    total,
    onGo,
}: {
    leaf: number;
    last: number;
    leaves: Leaf[];
    total: number;
    onGo: (next: number) => void;
}) {
    const nameOf = (index: number): string => {
        const it = leaves[index];
        if (!it) return "";
        if (it.kind === "cover") return "the cover";
        if (it.kind === "closing") return "the end";
        return `page ${it.page.pageNumber} of ${total}`;
    };

    return (
        <>
            <button
                type="button"
                onClick={() => onGo(leaf - 1)}
                disabled={leaf === 0}
                aria-label={leaf === 0 ? "Back" : `Back to ${nameOf(leaf - 1)}`}
                className={`${EDGE} left-0 disabled:pointer-events-none disabled:opacity-0`}
            >
                <Chevron direction="left" />
            </button>
            <button
                type="button"
                onClick={() => onGo(leaf + 1)}
                disabled={leaf === last}
                aria-label={
                    leaf === last ? "Forward" : `On to ${nameOf(leaf + 1)}`
                }
                className={`${EDGE} right-0 disabled:pointer-events-none disabled:opacity-0`}
            >
                <Chevron direction="right" />
            </button>

            <nav
                aria-label="Pages"
                className="pointer-events-auto absolute inset-x-0 bottom-0 flex justify-center gap-2 px-4 pb-4"
            >
                {leaves.map((_, index) => (
                    <button
                        key={index}
                        type="button"
                        onClick={() => onGo(index)}
                        aria-label={`Open ${nameOf(index)}`}
                        aria-current={index === leaf ? "true" : undefined}
                        className={`size-5 rounded-full border-2 border-ink transition duration-fast ease-gentle ${
                            index === leaf
                                ? "scale-110 bg-primary"
                                : "bg-paper hover:bg-secondary"
                        }`}
                    />
                ))}
            </nav>
        </>
    );
}

/**
 * The turn targets run the full height of the book so a tap anywhere down
 * either edge turns the page, but the chevron itself sits LOW on a phone:
 * within a thumb's reach, and off the words. From `sm` up it centres.
 */
const EDGE =
    "group absolute inset-y-0 z-10 flex w-16 items-end justify-center pb-16 " +
    "outline-hidden transition duration-base ease-gentle focus-visible:ring-2 " +
    "focus-visible:ring-ring focus-visible:ring-inset sm:w-20 sm:items-center sm:pb-0";

function Chevron({ direction }: { direction: "left" | "right" }) {
    return (
        <span className="flex size-11 items-center justify-center rounded-full border-2 border-ink bg-paper/90 shadow-[0_4px_0_0_var(--ink)] transition duration-base ease-gentle group-hover:-translate-y-0.5 group-active:translate-y-0">
            <svg
                viewBox="0 0 24 24"
                aria-hidden
                className="size-6"
                fill="none"
                stroke="var(--ink)"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <path
                    d={
                        direction === "left"
                            ? "M15 5 L8 12 L15 19"
                            : "M9 5 L16 12 L9 19"
                    }
                />
            </svg>
        </span>
    );
}
