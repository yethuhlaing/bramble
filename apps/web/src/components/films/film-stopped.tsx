"use client";

import { Button } from "@bramble/ui/components/button";
import { Empty } from "@bramble/ui/components/empty";
import { useMutation } from "@tanstack/react-query";
import { Film } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { retryFilm } from "@/lib/film-api";
import { useTRPCClient } from "@/utils/trpc";

/**
 * A Film whose Storyboard did not come out (SM17): nothing half-made is
 * shown, its charge was given back, and "Try again" draws it again from
 * the Blueprint the Guardian confirmed, so the conversation is not repeated
 * (`retryFilm` in `@/lib/film-api`). A safety refusal is the one stop with no way on, as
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
        <main className="mx-auto flex max-w-xl flex-1 flex-col justify-center px-6 py-16">
            <Empty
                icon={<Film />}
                title={
                    title
                        ? `${title} did not come out`
                        : "This one did not come out"
                }
                action={
                    refused ? (
                        <Button
                            variant="outline"
                            render={<Link href="/home" />}
                        >
                            Tell a different story
                        </Button>
                    ) : (
                        <div className="flex flex-wrap items-center justify-center gap-2">
                            <Button
                                variant="outline"
                                onClick={() => retry.mutate()}
                                disabled={retry.isPending}
                            >
                                {retry.isPending
                                    ? "Starting again…"
                                    : "Try again"}
                            </Button>
                            <Button
                                variant="ghost"
                                render={<Link href="/home" />}
                            >
                                Tell a different story
                            </Button>
                        </div>
                    )
                }
            >
                {reason ?? "It stopped before the end."} Nothing was shown to a
                child and nothing was used up.
            </Empty>
        </main>
    );
}
