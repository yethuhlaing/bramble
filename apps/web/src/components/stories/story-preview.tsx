"use client";

import type { Format, TextPlacement } from "@bramble/story";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import {
    PictureBookReader,
    type ReaderPage,
} from "@/components/reader/picture-book-reader";
import { useTRPC } from "@/utils/trpc";

import EditChat from "./edit-chat";

/**
 * Preview: the Guardian reads the whole Story as a picture book before any
 * Child sees a page of it (S10).
 *
 * The book on the left, the desk on the right. The reader shows each page
 * exactly as the PDF will print it, and the words on a page are the way to
 * change them: tap them, write, keep. Beside the book, one panel does the
 * rest — what can be done to the page that is open, the conversation that
 * made the Story and can still change it, and Finalise at the foot, where
 * it is always in reach and never on a page of its own.
 *
 * On a phone the panel is a sheet under the book rather than beside it,
 * open to its handle so the chat and Finalise are a thumb away, and it can
 * be pulled up when the conversation needs the room.
 *
 * Every semantic here is S10's and S9's (`updatePageText`,
 * `updatePageTextPlacement`, `regeneratePageText`,
 * `retryPageIllustration`, `finalise`); this component only decides where
 * they sit and what they are called.
 */

export type StoryPreviewProps = {
    childId: string;
    storyId: string;
    title: string | null;
    dedication: string | null;
    coverUrl: string | null;
    /** The Format the Story was drawn in (ADR 0012). */
    format?: Format;
    pages: ReaderPage[];
    /** Who the story is about, for the editing conversation's labels. */
    childName?: string;
};

export default function StoryPreview({
    childId,
    storyId,
    title,
    dedication,
    coverUrl,
    format = "portrait",
    pages,
    childName = "your child",
}: StoryPreviewProps) {
    const router = useRouter();
    const trpc = useTRPC();
    const queryClient = useQueryClient();

    /** Re-reads the Story after any change: one place, not five. */
    const reread = async () => {
        await queryClient.invalidateQueries({
            queryKey: trpc.story.get.queryKey({ childId, storyId }),
        });
        router.refresh();
    };
    const complain = (error: { message: string }) => toast.error(error.message);

    const saveText = useMutation(
        trpc.story.updatePageText.mutationOptions({
            onSuccess: reread,
            onError: complain,
        }),
    );
    const place = useMutation(
        trpc.story.updatePageTextPlacement.mutationOptions({
            onSuccess: reread,
            onError: complain,
        }),
    );
    const rewrite = useMutation(
        trpc.story.regeneratePageText.mutationOptions({
            onSuccess: reread,
            onError: complain,
        }),
    );
    const redraw = useMutation(
        trpc.story.retryPageIllustration.mutationOptions({
            onSuccess: reread,
            onError: complain,
        }),
    );
    const finalise = useMutation(
        trpc.story.finalise.mutationOptions({
            onSuccess: reread,
            onError: complain,
        }),
    );

    /**
     * Which leaf the book is open at, so the panel acts on that page. The
     * reader owns the turn; this only listens. Held in a ref as well as
     * state so the reader's `initialLeaf` survives a refresh without the
     * reader being told to re-open at it on every render.
     */
    const [leaf, setLeaf] = useState(0);
    const opened = useRef(0);
    const current = leaf >= 1 ? (pages[leaf - 1] ?? null) : null;
    const busy =
        saveText.isPending ||
        place.isPending ||
        rewrite.isPending ||
        redraw.isPending;

    return (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="flex min-h-0 flex-1 flex-col">
                <PictureBookReader
                    title={title}
                    coverUrl={coverUrl}
                    format={format}
                    dedication={dedication}
                    pages={pages}
                    initialLeaf={opened.current}
                    onLeafChange={(next) => {
                        opened.current = next;
                        setLeaf(next);
                    }}
                    editing={{
                        busy,
                        onSave: (page, text) =>
                            saveText.mutate({
                                childId,
                                storyId,
                                pageNumber: page.pageNumber,
                                text,
                            }),
                    }}
                />
            </div>

            <Panel>
                <PageDesk
                    page={current}
                    total={pages.length}
                    busy={busy}
                    onPlace={(placement) =>
                        current &&
                        place.mutate({
                            childId,
                            storyId,
                            pageNumber: current.pageNumber,
                            placement,
                        })
                    }
                    onRewrite={() =>
                        current &&
                        rewrite.mutate({
                            childId,
                            storyId,
                            pageNumber: current.pageNumber,
                        })
                    }
                    onRedraw={() =>
                        current &&
                        redraw.mutate({
                            childId,
                            storyId,
                            pageNumber: current.pageNumber,
                        })
                    }
                />
                <EditChat
                    childId={childId}
                    storyId={storyId}
                    childName={childName}
                />
                <FinaliseFoot
                    title={title}
                    busy={finalise.isPending}
                    onFinalise={() => finalise.mutate({ childId, storyId })}
                />
            </Panel>
        </div>
    );
}

/* ---------------------------------------------------------------- the panel */

/**
 * The desk beside the book. A column on a wide screen; on a phone, a sheet
 * under the book that opens to its handle and can be pulled up. In the
 * flow of the page either way — never over the book — so nothing it does
 * can hide a page.
 */
function Panel({ children }: { children: React.ReactNode }) {
    const [tall, setTall] = useState(false);
    const dragFrom = useRef<number | null>(null);

    return (
        <aside
            aria-label="The desk: change this page, keep talking, finalise"
            className={`flex shrink-0 flex-col border-t-2 border-ink/15 bg-background transition-[height] duration-base ease-gentle lg:h-auto lg:w-[400px] lg:border-t-0 lg:border-l-2 ${
                tall ? "h-[78svh]" : "h-[42svh]"
            }`}
        >
            {/* The handle: tap or drag to give the desk more room. */}
            <button
                type="button"
                aria-label={tall ? "Show more of the book" : "Show more of the desk"}
                aria-expanded={tall}
                onClick={() => setTall((was) => !was)}
                onPointerDown={(event) => {
                    dragFrom.current = event.clientY;
                }}
                onPointerUp={(event) => {
                    const from = dragFrom.current;
                    dragFrom.current = null;
                    if (from === null) return;
                    const dy = event.clientY - from;
                    if (Math.abs(dy) < 24) return;
                    setTall(dy < 0);
                }}
                className="flex h-6 w-full shrink-0 touch-none items-center justify-center lg:hidden"
            >
                <span className="h-1.5 w-12 rounded-full bg-ink/25" />
            </button>
            {children}
        </aside>
    );
}

/* The quiet pills on the desk: outline buttons in the soft sketch system. */
const QUIET =
    "sketch-btn bg-card px-3.5 py-2 text-sm outline-hidden " +
    "disabled:pointer-events-none disabled:opacity-50 " +
    "focus-visible:ring-2 focus-visible:ring-ring";

/**
 * What can be done to the page that is open: new words from the writer, a
 * new picture from the illustrator, and where on the picture the words sit.
 * On the cover there is nothing to do but read on.
 */
function PageDesk({
    page,
    total,
    busy,
    onPlace,
    onRewrite,
    onRedraw,
}: {
    page: ReaderPage | null;
    total: number;
    busy: boolean;
    onPlace: (placement: TextPlacement) => void;
    onRewrite: () => void;
    onRedraw: () => void;
}) {
    const placement = page?.textPlacement ?? "bottom";

    return (
        <section
            aria-label="This page"
            className="flex flex-col gap-3 border-b-2 border-dashed border-ink/15 px-5 pt-3 pb-4"
        >
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-lg leading-none">
                    {page ? `Page ${page.pageNumber} of ${total}` : "The cover"}
                </h2>
                {page ? (
                    <span className="text-xs text-muted-foreground">
                        Tap the words on the page to change them
                    </span>
                ) : null}
            </div>

            {page ? (
                <>
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={onRewrite}
                            disabled={busy}
                            className={QUIET}
                        >
                            Write it differently
                        </button>
                        <button
                            type="button"
                            onClick={onRedraw}
                            disabled={busy}
                            className={QUIET}
                        >
                            Draw it again
                        </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                            Words on the
                        </span>
                        <div
                            role="radiogroup"
                            aria-label="Where the words sit on this page"
                            className="flex rounded-full border-2 border-ink/20 p-0.5"
                        >
                            {(["bottom", "top"] as const).map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    role="radio"
                                    aria-checked={placement === option}
                                    disabled={busy}
                                    onClick={() =>
                                        placement !== option &&
                                        onPlace(option)
                                    }
                                    className={`rounded-full px-3 py-1 font-semibold text-xs transition duration-fast ease-gentle disabled:opacity-50 ${
                                        placement === option
                                            ? "bg-ink text-paper"
                                            : "text-ink hover:bg-secondary"
                                    }`}
                                >
                                    {option}
                                </button>
                            ))}
                        </div>
                        {placement === "top" ? (
                            <span className="basis-full text-xs text-muted-foreground">
                                The picture was drawn with its quiet band at
                                the bottom. &ldquo;Draw it again&rdquo; asks
                                for one with room at the top.
                            </span>
                        ) : null}
                    </div>
                </>
            ) : (
                <p className="text-sm text-muted-foreground">
                    Turn the page to change its words or its picture. The
                    title is set over the cover, never painted in.
                </p>
            )}
        </section>
    );
}

/**
 * Finalise, at the foot of the desk rather than as a last page: the
 * Guardian can do it from any page once they are satisfied, and the truth
 * about what it does is beside it (ADR 0002: a Book never changes).
 */
function FinaliseFoot({
    title,
    busy,
    onFinalise,
}: {
    title: string | null;
    busy: boolean;
    onFinalise: () => void;
}) {
    return (
        <footer className="flex shrink-0 flex-col gap-2 border-t-2 border-dashed border-ink/15 px-5 py-4">
            <button
                type="button"
                onClick={onFinalise}
                disabled={busy}
                className="sketch-btn sketch-btn-solid w-full px-6 py-3.5 text-base outline-hidden disabled:pointer-events-none disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring"
            >
                {busy
                    ? "Binding it…"
                    : title
                      ? `Finalise “${title}”`
                      : "Finalise this Book"}
            </button>
            <p className="text-center text-xs text-muted-foreground">
                It becomes a Book: the words and pictures stay exactly as you
                have read them.
            </p>
        </footer>
    );
}
