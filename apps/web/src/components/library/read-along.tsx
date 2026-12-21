"use client";

import { Button } from "@bramble/ui/components/button";
import { Card } from "@bramble/ui/components/card";
import { LabelText } from "@bramble/ui/components/label-text";
import { Tag } from "@bramble/ui/components/tag";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import DownloadFilmButton from "@/components/films/download-film-button";
import { FilmPlayer } from "@/components/films/film-player";
import type { FilmFormat } from "@/components/films/format";
import { ChoicePill } from "@/components/stories/settings-strip";
import { useStoryProgress } from "@/components/stories/use-story-progress";
import type { ReadAlongCost, ReadAlongView } from "@/types/read-along";
import { useTRPC } from "@/utils/trpc";

/**
 * The Read-Along on a Book's page (SM8): the Book read aloud as a video,
 * beside "Save as PDF".
 *
 * A Guardian picks a Voice from the stock Voices and confirms; the Book is
 * read in it while they watch the progress, and then it plays here and can
 * be saved. A Voice that already has one offers play and save, never a
 * second request. Everything shown is the server's account
 * (`readAlong.forBook`), so leaving and coming back shows the same thing.
 *
 * Making one costs Credits (SM14): the price and the balance are shown
 * before the Guardian confirms, and the shortfall in place of a confirm
 * that would be refused.
 */
export function ReadAlongButton({
    childId,
    bookId,
    title,
    format,
    watermark,
    className,
}: {
    childId: string;
    bookId: string;
    title: string | null;
    format: FilmFormat;
    /** The Book's Editions carry the free-tier stamp, and so does this. */
    watermark: boolean;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Button
                variant="ghost"
                size="sm"
                onClick={() => setOpen(true)}
                className={className}
            >
                Read-Along
            </Button>
            {open ? (
                <ReadAlongSheet
                    childId={childId}
                    bookId={bookId}
                    book={{ title, format, watermark }}
                    onClose={() => setOpen(false)}
                />
            ) : null}
        </>
    );
}

type BookFacts = {
    title: string | null;
    format: FilmFormat;
    watermark: boolean;
};

/**
 * A sheet over the reader: rising from the foot on a phone, centred on a
 * wider screen. Closed by its button, by Escape, or by the backdrop.
 */
function ReadAlongSheet({
    childId,
    bookId,
    book,
    onClose,
}: {
    childId: string;
    bookId: string;
    book: BookFacts;
    onClose: () => void;
}) {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const sheetRef = useRef<HTMLDivElement>(null);
    // Held in a ref so a new `onClose` each render neither re-binds the key
    // nor pulls focus back to the sheet mid-use.
    const closeLatest = useRef(onClose);
    closeLatest.current = onClose;

    useEffect(() => {
        sheetRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") closeLatest.current();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    const forBookKey = trpc.readAlong.forBook.queryKey({ childId, bookId });
    const query = useQuery(
        trpc.readAlong.forBook.queryOptions({ childId, bookId }),
    );
    const refresh = useCallback(
        () => queryClient.invalidateQueries({ queryKey: forBookKey }),
        [queryClient, forBookKey],
    );

    const request = useMutation(
        trpc.readAlong.request.mutationOptions({
            onSuccess: () => refresh(),
            onError: (error) => toast.error(error.message),
        }),
    );

    const readAlongs = query.data?.readAlongs ?? [];
    const voices = query.data?.voices ?? [];
    const [picked, setPicked] = useState<string | null>(null);
    const voice =
        picked ??
        readAlongs.find((entry) => entry.status === "ready")?.voice ??
        readAlongs.find((entry) => entry.status === "rendering")?.voice ??
        voices[0]?.id ??
        null;
    const current = readAlongs.find((entry) => entry.voice === voice);
    const voiceName = voices.find((entry) => entry.id === voice)?.name ?? "";

    return (
        <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <Card
                ref={sheetRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-labelledby="read-along-title"
                className="max-h-[92svh] w-full max-w-xl gap-5 overflow-y-auto rounded-b-none px-5 py-6 outline-none sm:rounded-b-[24px] sm:px-8"
            >
                <header className="flex items-start justify-between gap-4">
                    <div>
                        <LabelText>Read-Along</LabelText>
                        <h2 id="read-along-title" className="type-h3 mt-2">
                            {book.title ?? "This story"}, read aloud
                        </h2>
                        <p className="type-small mt-1 text-ink-3">
                            The Book&rsquo;s own pages and words, read in the
                            voice you choose.
                        </p>
                    </div>
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Close"
                        onClick={onClose}
                    >
                        <X />
                    </Button>
                </header>

                {query.isPending ? (
                    <p className="type-small text-ink-3">One moment…</p>
                ) : query.error ? (
                    <p className="type-small text-ink-3">
                        {query.error.message}
                    </p>
                ) : (
                    <>
                        <fieldset className="flex flex-col gap-1.5">
                            <legend className="type-small mb-1.5 text-ink-2">
                                Who reads it
                            </legend>
                            <div
                                role="radiogroup"
                                aria-label="Voice"
                                className="flex flex-wrap gap-1.5"
                            >
                                {voices.map((entry) => {
                                    const made =
                                        readAlongs.find(
                                            (r) => r.voice === entry.id,
                                        )?.status === "ready";
                                    return (
                                        <ChoicePill
                                            key={entry.id}
                                            selected={voice === entry.id}
                                            title={entry.description}
                                            onClick={() => setPicked(entry.id)}
                                        >
                                            {entry.name}
                                            {made ? " ✓" : ""}
                                        </ChoicePill>
                                    );
                                })}
                            </div>
                            <p className="type-small text-ink-3">
                                {voices.find((entry) => entry.id === voice)
                                    ?.description ?? ""}
                            </p>
                        </fieldset>

                        {current ? (
                            <VoicePanel
                                childId={childId}
                                book={book}
                                voiceName={voiceName}
                                state={current}
                                cost={query.data?.cost ?? null}
                                asking={request.isPending}
                                onAsk={() =>
                                    request.mutate({
                                        childId,
                                        bookId,
                                        voice: current.voice,
                                    })
                                }
                                onSettled={refresh}
                            />
                        ) : null}
                    </>
                )}
            </Card>
        </div>
    );
}

/**
 * What asking costs, and the confirm — or, when the balance does not cover
 * it, how far short the Guardian is and where to buy more.
 */
function Confirm({
    cost,
    asking,
    label,
    pendingLabel,
    onAsk,
}: {
    cost: ReadAlongCost | null;
    asking: boolean;
    label: string;
    pendingLabel: string;
    onAsk: () => void;
}) {
    if (cost && cost.shortBy > 0) {
        return (
            <p className="text-ink-2">
                A Read-Along of this Book costs {cost.price} Credits and you
                have {cost.balance}. You need {cost.shortBy} more.{" "}
                <Link
                    href="/account"
                    className="text-ink underline underline-offset-4 hover:text-sage"
                >
                    Get Credits
                </Link>
            </p>
        );
    }
    return (
        <>
            {cost ? (
                <p className="type-small text-ink-3">
                    {cost.price} Credits. You have {cost.balance}.
                </p>
            ) : null}
            <Button onClick={onAsk} disabled={asking}>
                {asking ? pendingLabel : label}
            </Button>
        </>
    );
}

/** What one Voice's Read-Along offers, by where it stands. */
function VoicePanel({
    childId,
    book,
    voiceName,
    state,
    cost,
    asking,
    onAsk,
    onSettled,
}: {
    childId: string;
    book: BookFacts;
    voiceName: string;
    state: ReadAlongView;
    cost: ReadAlongCost | null;
    asking: boolean;
    onAsk: () => void;
    onSettled: () => void;
}) {
    switch (state.status) {
        case "ready":
            return (
                <MadeReadAlong
                    childId={childId}
                    book={book}
                    editionId={state.editionId}
                    durationSeconds={state.durationSeconds ?? 0}
                />
            );
        case "rendering":
            return (
                <Rendering
                    jobId={state.jobId}
                    voiceName={voiceName}
                    onSettled={onSettled}
                />
            );
        case "failed":
            return (
                <div className="flex flex-col items-start gap-3">
                    <p className="text-ink-2">
                        {state.reason} Your Credits were given back.
                    </p>
                    <Confirm
                        cost={cost}
                        asking={asking}
                        label="Try again"
                        pendingLabel="Asking again…"
                        onAsk={onAsk}
                    />
                </div>
            );
        case "none":
            return (
                <div className="flex flex-col items-start gap-3">
                    <p className="type-small text-ink-3">
                        It takes a few minutes. You can close this and come
                        back; it carries on without you.
                    </p>
                    <Confirm
                        cost={cost}
                        asking={asking}
                        label={`Make it, read by ${voiceName}`}
                        pendingLabel="Starting…"
                        onAsk={onAsk}
                    />
                </div>
            );
    }
}

/** A Read-Along on its way: the progress the job publishes as it reads. */
function Rendering({
    jobId,
    voiceName,
    onSettled,
}: {
    jobId: string;
    voiceName: string;
    onSettled: () => void;
}) {
    const { latest, finished } = useStoryProgress(jobId);
    useEffect(() => {
        if (finished) onSettled();
    }, [finished, onSettled]);
    const percent = Math.round((latest?.ratio ?? 0) * 100);

    return (
        <div className="flex flex-col gap-2" aria-live="polite">
            <p className="text-ink-2">
                {voiceName} is reading it now. You can close this and come back.
            </p>
            <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-label="Read-Along progress"
                className="h-2 w-full overflow-hidden rounded-full bg-hairline"
            >
                <div
                    className="h-full rounded-full bg-sage transition-[width] duration-base ease-gentle"
                    style={{ width: `${Math.max(percent, 4)}%` }}
                />
            </div>
        </div>
    );
}

/** A made Read-Along: played in place, saved beside the PDF. */
function MadeReadAlong({
    childId,
    book,
    editionId,
    durationSeconds,
}: {
    childId: string;
    book: BookFacts;
    editionId: string;
    durationSeconds: number;
}) {
    const trpc = useTRPC();
    const signed = useQuery(
        trpc.readAlong.signedUrl.queryOptions({ childId, editionId }),
    );
    const url = signed.data?.url ?? null;

    return (
        <div className="flex flex-col items-center gap-3">
            <FilmPlayer
                film={{
                    title: book.title,
                    format: book.format,
                    durationSeconds,
                    watermark: book.watermark,
                }}
                url={url}
            />
            <div className="flex items-center gap-2">
                <Tag>Ready</Tag>
                <DownloadFilmButton url={url} label="Save the Read-Along" />
            </div>
        </div>
    );
}
