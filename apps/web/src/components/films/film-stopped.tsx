"use client";

import { Mascot } from "@bramble/ui/components/brand/mascot";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { retryFilm } from "@/lib/film-api";
import { useTRPCClient } from "@/utils/trpc";

/**
 * A Film that failed, failed whole (ADR 0013): nothing half-made is shown,
 * nothing was consumed, and "Try again" makes it again from the Blueprint
 * the Guardian confirmed, so the conversation is not repeated (`retryFilm`
 * in `@/lib/film-api`). A safety refusal is the one stop with no way on, as
 * for a Book.
 */
export default function FilmStopped({
    childId,
    storyId,
    title,
    reason,
    refused,
}: {
    childId: string;
    storyId: string;
    title: string | null;
    reason: string | null;
    refused: boolean;
}) {
    const router = useRouter();
    const client = useTRPCClient();

    const retry = useMutation({
        mutationFn: () => retryFilm(client, { childId, storyId }),
        onSuccess: (made) => {
            if (made.storyId === storyId) router.refresh();
            else router.push(`/films/${made.storyId}?child=${childId}`);
        },
        onError: (error: Error) => toast.error(error.message),
    });

    return (
        <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
            <Mascot
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="size-24"
            />
            <h1 className="text-balance text-3xl">
                {title
                    ? `${title} did not come out`
                    : "This one did not come out"}
            </h1>
            <p className="text-muted-foreground max-w-md">
                {reason ?? "Pip put the pencil down."} Nothing was shown to a
                child and nothing was used up.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
                {refused ? null : (
                    <button
                        type="button"
                        onClick={() => retry.mutate()}
                        disabled={retry.isPending}
                        className="sketch-btn sketch-btn-solid px-7 py-3.5 text-base disabled:pointer-events-none disabled:opacity-60"
                    >
                        {retry.isPending ? "Starting again…" : "Try again"}
                    </button>
                )}
                <Link
                    href="/films/new"
                    className="hand underline underline-offset-4 decoration-ink/25"
                >
                    Make a different film
                </Link>
            </div>
        </main>
    );
}
