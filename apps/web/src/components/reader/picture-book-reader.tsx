"use client";

import type { Format, TextPlacement } from "@bramble/story";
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
 * **The page is laid out the way the PDF is.** The PDF sets the words in
 * Andika at 16pt on a 540pt-wide page, wrapped to the page width inside a
 * 36pt inset, centred, over a 30% Text Well with a paper scrim. This sets
 * the same face at the same fraction of the sheet's width (`cqw`, so the
 * sheet is its own ruler), the same inset, the same well, centred — so the
 * words a Guardian reads here break where they will break on paper. The
 * reader text-size setting scales that by a factor rather than replacing
 * it, and is a reading aid, not a layout.
 *
 * It is a reader, not an editor. The one editing affordance it knows about
 * is `editing`: when given, tapping the words on a page turns them into a
 * box to write in, in the same place, so a Guardian edits what they see
 * where they see it. Everything else a surface wants to *do* to a page
 * arrives through `pageAction`, rendered inside the page it belongs to.
 */

/** One leaf of the book, as both `story.get` and `edition.web` return it. */
export type ReaderPage = {
    pageNumber: number;
    text: string;
    /** Signed, short-lived. Null while the art is still being drawn. */
    artUrl: string | null;
    /** Which band the words sit over. Absent means the bottom. */
    textPlacement?: TextPlacement;
};

/** The page's shape, as CSS. The art was drawn at exactly this ratio. */
const ASPECT: Record<Format, string> = {
    portrait: "3 / 4",
    landscape: "4 / 3",
    square: "1 / 1",
};

/**
 * The PDF's type, as fractions of the page width (render.ts, screen_pdf
 * portrait: 540pt wide, 36pt inset, 16pt body, 30pt title, 1.4 leading).
 * Expressed in `cqw` against the sheet so every Format and every screen
 * size keeps the same proportions as the printed page.
 */
const PDF = {
    inset: "6.67cqw",
    body: "2.96cqw",
    title: "5.56cqw",
    dedication: "2.22cqw",
    leading: 1.4,
} as const;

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
     * Tap-to-edit on the words of a page. W5 passes this; W6 passes
     * nothing and the words are just words.
     */
    editing?: {
        busy: boolean;
        onSave: (page: ReaderPage, text: string) => void;
    };
    /**
     * Affordances for the page currently open, rendered within the page so
     * a control can never appear on a page it does not act on.
     */
    pageAction?: (page: ReaderPage) => React.ReactNode;
    /**
     * A closing leaf after the last page: W6's reread invitation. The book
     * has no closing leaf when this is omitted.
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
    editing,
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

    // The pictures either side of this one are fetched before they are
    // asked for, so a page turn shows a page rather than a blank sheet
    // while the signed URL resolves. The browser keeps them; the leaf that
    // mounts next finds its art already there.
    useEffect(() => {
        const urls = [leaf - 1, leaf + 1, leaf + 2]
            .map((index) => leaves[index])
            .map((it) =>
                it?.kind === "page"
                    ? it.page.artUrl
                    : it?.kind === "cover"
                      ? coverUrl
                      : null,
            )
            .filter((url): url is string => Boolean(url));
        for (const url of urls) {
            const image = new Image();
            image.decoding = "async";
            image.src = url;
        }
        // The leaves array is rebuilt every render; its contents are what
        // matter, and those are keyed by the pages and the cover.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [leaf, pages, coverUrl]);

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
    // costs one listener and works for mouse drags too. A swipe that began
    // in the edit box is a text selection, not a page turn.
    const swipeFrom = useRef<{ x: number; y: number } | null>(null);
    const onPointerDown = (event: React.PointerEvent) => {
        if ((event.target as HTMLElement).closest("textarea, button, a")) {
            swipeFrom.current = null;
            return;
        }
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

    // The reader's text-size setting, as a factor on the PDF's size: 1 is
    // the printed page, exactly.
    const [textSize] = useReaderTextSize();

    return (
        <div
            ref={surface}
            style={
                {
                    "--reader-scale": READER_TEXT_SIZES[textSize],
                } as React.CSSProperties
            }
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
                        format={format}
                        editing={editing}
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
 * allows, centred on a dark table. The sheet is a size container, so the
 * type inside it is measured against its own width exactly as the PDF's
 * type is measured against the page.
 */
function Sheet({
    format,
    children,
}: {
    format: Format;
    children: React.ReactNode;
}) {
    return (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-ink/92 pb-12 sm:p-4 sm:pb-12">
            <div
                className="relative h-full max-h-full w-auto max-w-full overflow-hidden bg-secondary shadow-[0_24px_60px_-24px_rgba(0,0,0,0.6)] sm:rounded-2xl"
                style={{
                    aspectRatio: ASPECT[format],
                    containerType: "inline-size",
                }}
            >
                {children}
            </div>
        </div>
    );
}

/** The Text Well's scrim: paper fading into the picture. */
const WELL_SCRIM: Record<TextPlacement, string> = {
    bottom: "pointer-events-none absolute inset-x-0 bottom-0 h-[36%] bg-gradient-to-t from-paper via-paper/85 to-transparent",
    top: "pointer-events-none absolute inset-x-0 top-0 h-[36%] bg-gradient-to-b from-paper via-paper/85 to-transparent",
};

/** The story's type, at the PDF's size times the reader's setting. */
function storyType(size: string): React.CSSProperties {
    return {
        fontSize: `calc(${size} * var(--reader-scale, 1))`,
        lineHeight: PDF.leading,
    };
}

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
            <div className={WELL_SCRIM.top} />
            {/* The title over the Cover's Text Well, which is at the top. */}
            <div
                className="absolute inset-x-0 top-0 flex h-[30%] flex-col items-center justify-center gap-[1cqw] text-center"
                style={{ paddingInline: PDF.inset }}
            >
                <h1
                    className="text-balance font-story text-ink"
                    style={{ ...storyType(PDF.title), lineHeight: 1.2 }}
                >
                    {title ?? "An untitled story"}
                </h1>
                {dedication ? (
                    <p
                        className="text-balance font-story text-ink/75"
                        style={{ ...storyType(PDF.dedication), lineHeight: 1.33 }}
                    >
                        {dedication}
                    </p>
                ) : null}
            </div>
        </Sheet>
    );
}

function PageLeaf({
    page,
    format,
    editing,
    action,
}: {
    page: ReaderPage;
    format: Format;
    editing?: PictureBookReaderProps["editing"];
    action?: React.ReactNode;
}) {
    const placement = page.textPlacement ?? "bottom";
    const [draft, setDraft] = useState<string | null>(null);

    // A fresh page is never mid-edit: the leaf remounts on every turn, and
    // a save that lands replaces the words under the box.
    useEffect(() => {
        setDraft(null);
    }, [page.text]);

    const save = () => {
        if (!editing || draft === null) return;
        const text = draft.trim();
        if (text.length === 0 || text === page.text) {
            setDraft(null);
            return;
        }
        editing.onSave(page, text);
        setDraft(null);
    };

    return (
        <Sheet format={format}>
            <Art
                url={page.artUrl}
                alt=""
                className="absolute inset-0"
                fallback="page"
            />
            <div className={WELL_SCRIM[placement]} />
            {/*
                The words, over the Text Well, at the PDF's size and inset,
                centred as the PDF centres them. The box they turn into on
                a tap sits in exactly the same place, so the edit is made
                on the page rather than beside it.
            */}
            <div
                className={`absolute inset-x-0 flex h-[30%] flex-col ${
                    placement === "top" ? "top-0" : "bottom-0"
                }`}
                style={{ paddingInline: PDF.inset }}
            >
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                    <div className="m-auto flex w-full flex-col items-center gap-[1.5cqw]">
                        {editing && draft !== null ? (
                            <form
                                className="flex w-full flex-col items-center gap-[1.5cqw]"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    save();
                                }}
                            >
                                <textarea
                                    value={draft}
                                    autoFocus
                                    rows={3}
                                    maxLength={2000}
                                    aria-label={`The words on page ${page.pageNumber}`}
                                    onChange={(event) =>
                                        setDraft(event.target.value)
                                    }
                                    onKeyDown={(event) => {
                                        if (event.key === "Escape") {
                                            event.preventDefault();
                                            setDraft(null);
                                        }
                                        if (
                                            event.key === "Enter" &&
                                            (event.metaKey || event.ctrlKey)
                                        ) {
                                            event.preventDefault();
                                            save();
                                        }
                                    }}
                                    style={storyType(PDF.body)}
                                    className="w-full resize-none rounded-[1.5cqw] border-2 border-ink/40 bg-paper/95 px-[2cqw] py-[1.5cqw] text-center font-story text-ink outline-hidden focus-visible:border-ink"
                                />
                                <div className="flex gap-2">
                                    <button
                                        type="submit"
                                        disabled={
                                            editing.busy || !draft.trim()
                                        }
                                        className={PILL_SOLID}
                                    >
                                        Keep these words
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDraft(null)}
                                        className={PILL}
                                    >
                                        Leave it
                                    </button>
                                </div>
                            </form>
                        ) : editing ? (
                            <button
                                type="button"
                                disabled={editing.busy}
                                onClick={() => setDraft(page.text)}
                                title="Tap to change the words"
                                aria-label={`Change the words on page ${page.pageNumber}`}
                                style={storyType(PDF.body)}
                                className="w-full cursor-text rounded-[1.5cqw] px-[1cqw] py-[0.5cqw] text-center font-story text-ink outline-hidden transition duration-base ease-gentle hover:bg-paper/70 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                            >
                                {page.text}
                            </button>
                        ) : (
                            <p
                                className="w-full text-center font-story text-ink"
                                style={storyType(PDF.body)}
                            >
                                {page.text}
                            </p>
                        )}
                        {action ? <div>{action}</div> : null}
                    </div>
                </div>
            </div>
        </Sheet>
    );
}

/* The quiet pill on a page, and its solid twin. Small on purpose: these
   sit inside the picture. */
const PILL =
    "rounded-full border-2 border-ink bg-paper px-3.5 py-1.5 font-semibold text-xs text-ink " +
    "shadow-[0_3px_0_0_var(--ink)] outline-hidden transition duration-base ease-gentle " +
    "hover:-translate-y-0.5 active:translate-y-0 focus-visible:ring-2 focus-visible:ring-ring " +
    "disabled:pointer-events-none disabled:opacity-50";
const PILL_SOLID = `${PILL} bg-primary text-primary-foreground`;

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
                className={`${className ?? ""} ink-shimmer flex items-center justify-center bg-secondary`}
            >
                <span className="ink-breathe font-semibold text-sm text-muted-foreground">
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
            decoding="async"
            className={`${className ?? ""} h-full w-full object-cover`}
        />
    );
}

/* -------------------------------------------------------------------- turns */

/**
 * The page turns. Two big edge targets on a phone (thumb-reachable, either
 * hand) and a dot row that is also a jump control, with the page count
 * beside it rather than under it.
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
    const here = leaves[leaf];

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
                className="pointer-events-auto absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 px-4 pb-4"
            >
                {leaves.map((_, index) => (
                    <button
                        key={index}
                        type="button"
                        onClick={() => onGo(index)}
                        aria-label={`Open ${nameOf(index)}`}
                        aria-current={index === leaf ? "true" : undefined}
                        className={`size-4 rounded-full border-2 border-paper/80 transition duration-fast ease-gentle sm:size-5 ${
                            index === leaf
                                ? "scale-110 bg-primary"
                                : "bg-ink/40 hover:bg-paper/60"
                        }`}
                    />
                ))}
                <span className="ml-2 font-semibold text-xs text-paper/70 tabular-nums">
                    {here?.kind === "page"
                        ? `${here.page.pageNumber} of ${total}`
                        : here?.kind === "cover"
                          ? "Cover"
                          : "The end"}
                </span>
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
    "group absolute inset-y-0 z-10 flex w-16 items-end justify-center pb-20 " +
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
