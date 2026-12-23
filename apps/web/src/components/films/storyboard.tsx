"use client";

import { aspectRatio, MOTION_NOTE_MAX_LENGTH } from "@bramble/story";
import { Button } from "@bramble/ui/components/button";
import { Textarea } from "@bramble/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import type { StoryboardView } from "@/types/films";
import { useTRPC } from "@/utils/trpc";

/**
 * The Storyboard (SM18): every Shot of a Film before any animation is paid
 * for — its still, its words and its Motion Note, in order. This is where a
 * wrong picture or stray lettering is fixed while it is cheap, and where
 * the Guardian says what should move.
 *
 * A still is redrawn within the illustration retry budget, a Motion Note is
 * rewritten inline; both are free and both persist, so leaving and coming
 * back shows the same Storyboard. The foot says what Animate will cost; the
 * Animate action itself is not here yet.
 */
export default function Storyboard({
    childId,
    storyId,
    initial,
}: {
    childId: string;
    storyId: string;
    initial: StoryboardView;
}) {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const options = trpc.film.storyboard.queryOptions({ childId, storyId });
    const { data = initial } = useQuery({ ...options, initialData: initial });

    const reread = () =>
        queryClient.invalidateQueries({ queryKey: options.queryKey });
    const complain = (error: { message: string }) => toast.error(error.message);

    const redraw = useMutation(
        trpc.film.redrawStill.mutationOptions({
            onSuccess: reread,
            onError: complain,
        }),
    );
    const editNote = useMutation(
        trpc.film.editMotionNote.mutationOptions({
            onSuccess: reread,
            onError: complain,
        }),
    );

    const redrawing = redraw.isPending ? redraw.variables?.shotNumber : null;
    const { animate, redraws } = data;

    return (
        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
            <header className="flex flex-col gap-2">
                <p className="type-small tracking-wide text-ink-3 uppercase">
                    Storyboard
                </p>
                <h1 className="type-h1">{data.title ?? "Your film"}</h1>
                <p className="max-w-2xl text-ink-2">
                    Every shot, before anything moves. Redraw a picture that is
                    not right, and say what should move in each one.
                </p>
            </header>

            <ol className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {data.shots.map((shot) => (
                    <li key={shot.shotNumber}>
                        <ShotCard
                            shot={shot}
                            aspect={aspectRatio(data.format)}
                            canRedraw={
                                redraws.remaining > 0 && !redraw.isPending
                            }
                            redrawing={redrawing === shot.shotNumber}
                            onRedraw={() =>
                                redraw.mutate({
                                    childId,
                                    storyId,
                                    shotNumber: shot.shotNumber,
                                })
                            }
                            saving={
                                editNote.isPending &&
                                editNote.variables?.shotNumber ===
                                    shot.shotNumber
                            }
                            onSaveNote={(motionNote) =>
                                editNote.mutateAsync({
                                    childId,
                                    storyId,
                                    shotNumber: shot.shotNumber,
                                    motionNote,
                                })
                            }
                        />
                    </li>
                ))}
            </ol>

            <footer className="flex flex-col gap-3 rounded-3xl border border-hairline bg-paper px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1">
                    <p className="text-ink">
                        Animating this film costs {animate.price} Credits.
                    </p>
                    <p className="type-small text-ink-3">
                        You have {animate.balance}.{" "}
                        {animate.shortBy > 0
                            ? `You need ${animate.shortBy} more.`
                            : "That is enough."}{" "}
                        {redraws.remaining === 1
                            ? "1 free redraw left."
                            : `${redraws.remaining} free redraws left.`}
                    </p>
                </div>
                {animate.shortBy > 0 ? (
                    <Button variant="outline" render={<Link href="/account" />}>
                        Get Credits
                    </Button>
                ) : null}
            </footer>
        </main>
    );
}

type Shot = StoryboardView["shots"][number];

function ShotCard({
    shot,
    aspect,
    canRedraw,
    redrawing,
    onRedraw,
    saving,
    onSaveNote,
}: {
    shot: Shot;
    aspect: number;
    canRedraw: boolean;
    redrawing: boolean;
    onRedraw: () => void;
    saving: boolean;
    onSaveNote: (motionNote: string) => Promise<unknown>;
}) {
    const [draft, setDraft] = useState<string | null>(null);
    const editing = draft !== null;

    const save = async () => {
        if (draft === null) return;
        try {
            await onSaveNote(draft);
            setDraft(null);
        } catch {
            // Refused: the reason is shown, the draft kept to fix.
        }
    };

    return (
        <article className="flex h-full flex-col gap-3 rounded-3xl border border-hairline bg-paper p-3">
            <div
                className="relative overflow-hidden rounded-2xl bg-ink/5"
                style={{ aspectRatio: aspect }}
            >
                {shot.stillUrl ? (
                    // Signed, short-lived and private: not for the image optimiser.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={shot.stillUrl}
                        alt={`Shot ${shot.shotNumber}`}
                        className={`h-full w-full object-cover transition-opacity ${redrawing ? "opacity-40" : ""}`}
                    />
                ) : null}
                <span className="type-small absolute top-2 left-2 rounded-full bg-paper/90 px-2.5 py-0.5 text-ink-2">
                    {shot.shotNumber}
                </span>
            </div>

            <p className="px-1 text-ink">{shot.text}</p>

            <div className="flex flex-col gap-2 px-1">
                <p className="type-small text-ink-3">What moves</p>
                {editing ? (
                    <>
                        <Textarea
                            value={draft}
                            maxLength={MOTION_NOTE_MAX_LENGTH}
                            onChange={(event) => setDraft(event.target.value)}
                            aria-label={`What moves in shot ${shot.shotNumber}`}
                            className="min-h-20"
                            autoFocus
                        />
                        <div className="flex gap-2">
                            <Button
                                size="sm"
                                onClick={save}
                                disabled={saving || draft.trim().length === 0}
                            >
                                {saving ? "Saving…" : "Keep"}
                            </Button>
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setDraft(null)}
                                disabled={saving}
                            >
                                Cancel
                            </Button>
                        </div>
                    </>
                ) : (
                    <button
                        type="button"
                        onClick={() => setDraft(shot.motionNote ?? "")}
                        className="rounded-xl text-left text-ink-2 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-sage/30 focus-visible:outline-none"
                    >
                        {shot.motionNote ?? "Say what moves"}
                    </button>
                )}
            </div>

            <div className="mt-auto px-1 pb-1">
                <Button
                    size="sm"
                    variant="outline"
                    onClick={onRedraw}
                    disabled={!canRedraw}
                >
                    <RefreshCw aria-hidden />
                    {redrawing ? "Redrawing…" : "Redraw picture"}
                </Button>
            </div>
        </article>
    );
}
