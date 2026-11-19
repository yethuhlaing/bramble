"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import {
    PictureBookReader,
    type ReaderPage,
} from "@/components/reader/picture-book-reader";
import { useTRPC } from "@/utils/trpc";

/**
 * Preview: the Guardian reads the whole Story as a picture book before any
 * Child sees a page of it (S10).
 *
 * It is the reader with three things tucked into the page it is open at —
 * fix the words, ask for different words, ask for a different picture — and
 * one closing leaf that finalises. There is no toolbar: a control that acts
 * on page four has no business being visible on page one.
 *
 * Every semantic here is S10's and S9's (`updatePageText`, `regeneratePageText`,
 * `retryPageIllustration`, `finalise`); this component only decides where
 * they sit and what they are called.
 */

export type StoryPreviewProps = {
    childId: string;
    storyId: string;
    title: string | null;
    dedication: string | null;
    coverUrl: string | null;
    pages: ReaderPage[];
    /** True for the fixture Story: nothing to call, so nothing to offer. */
    isFixture: boolean;
};

export default function StoryPreview({
    childId,
    storyId,
    title,
    dedication,
    coverUrl,
    pages,
    isFixture,
}: StoryPreviewProps) {
    const router = useRouter();
    const trpc = useTRPC();
    const queryClient = useQueryClient();

    /** Re-reads the Story after any change: one place, not four. */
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

    return (
        <PictureBookReader
            title={title}
            coverUrl={coverUrl}
            dedication={dedication}
            pages={pages}
            pageAction={
                isFixture
                    ? undefined
                    : (page) => (
                          <PageTools
                              page={page}
                              busy={
                                  saveText.isPending ||
                                  rewrite.isPending ||
                                  redraw.isPending
                              }
                              onSave={(text) =>
                                  saveText.mutate({
                                      childId,
                                      storyId,
                                      pageNumber: page.pageNumber,
                                      text,
                                  })
                              }
                              onRewrite={() =>
                                  rewrite.mutate({
                                      childId,
                                      storyId,
                                      pageNumber: page.pageNumber,
                                  })
                              }
                              onRedraw={() =>
                                  redraw.mutate({
                                      childId,
                                      storyId,
                                      pageNumber: page.pageNumber,
                                  })
                              }
                          />
                      )
            }
            closing={
                <FinaliseMoment
                    title={title}
                    busy={finalise.isPending}
                    disabled={isFixture}
                    onFinalise={() => finalise.mutate({ childId, storyId })}
                />
            }
        />
    );
}

/* -------------------------------------------------------- page affordances */

const QUIET =
    "rounded-full border-2 border-ink bg-paper px-4 py-2 font-semibold text-sm " +
    "outline-hidden transition duration-base ease-gentle hover:bg-secondary " +
    "active:translate-y-0.5 disabled:pointer-events-none disabled:opacity-50 " +
    "focus-visible:ring-2 focus-visible:ring-ring";

function PageTools({
    page,
    busy,
    onSave,
    onRewrite,
    onRedraw,
}: {
    page: ReaderPage;
    busy: boolean;
    onSave: (text: string) => void;
    onRewrite: () => void;
    onRedraw: () => void;
}) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(page.text);

    if (editing) {
        return (
            <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    onSave(draft);
                    setEditing(false);
                }}
            >
                <textarea
                    value={draft}
                    autoFocus
                    rows={4}
                    maxLength={2000}
                    aria-label={`The words on page ${page.pageNumber}`}
                    onChange={(event) => setDraft(event.target.value)}
                    className="w-full rounded-2xl border-2 border-ink bg-cream px-4 py-3 font-display text-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex gap-3">
                    <button
                        type="submit"
                        disabled={busy || !draft.trim()}
                        className={QUIET}
                    >
                        Keep these words
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setDraft(page.text);
                            setEditing(false);
                        }}
                        className={QUIET}
                    >
                        Leave it
                    </button>
                </div>
            </form>
        );
    }

    return (
        <div className="flex flex-wrap gap-3">
            <button
                type="button"
                onClick={() => {
                    setDraft(page.text);
                    setEditing(true);
                }}
                className={QUIET}
            >
                Change the words
            </button>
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
    );
}

/* ----------------------------------------------------- the Finalise moment */

/**
 * Finalise, as the last page rather than a dialog: the Guardian has just read
 * the whole book, so the question belongs where the book ends. One sentence,
 * one button, and the truth about what it does (ADR 0002: a Book never
 * changes).
 */
function FinaliseMoment({
    title,
    busy,
    disabled,
    onFinalise,
}: {
    title: string | null;
    busy: boolean;
    disabled: boolean;
    onFinalise: () => void;
}) {
    return (
        <div className="flex max-w-md flex-col items-center gap-5 text-center">
            <h2 className="text-balance text-3xl sm:text-4xl">
                {title ? `That's ${title}.` : "That's the whole story."}
            </h2>
            <p className="text-muted-foreground">
                Finalise it and it becomes a Book — the words and pictures stay
                exactly as you have just read them.
            </p>
            <button
                type="button"
                onClick={onFinalise}
                disabled={busy || disabled}
                className="inline-flex items-center justify-center rounded-full border-2 border-ink bg-primary px-8 py-4 font-semibold text-base text-primary-foreground shadow-[0_6px_0_0_var(--coral)] outline-hidden transition duration-base ease-gentle hover:-translate-y-1 active:translate-y-0 disabled:pointer-events-none disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring"
            >
                {busy ? "Binding it…" : "Finalise this Book"}
            </button>
        </div>
    );
}
