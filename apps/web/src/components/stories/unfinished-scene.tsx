"use client";

import { Mascot } from "@bramble/ui/components/brand/mascot";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

/**
 * Generation stopped partway and some of the Story already exists (S4).
 *
 * Every Page shown here was written and then passed the post-generation
 * safety gate before it was stored, so showing it costs nothing and throwing
 * it away costs a model call per Page. The one failure that never reaches
 * this scene is a safety refusal: `story.generate` rejects a resume of one,
 * and the Story screen sends it to the full stop instead.
 *
 * "Finish this story" is `story.generate` again. The job skips every Page
 * already written — including any the Guardian has since edited — and
 * generates only the gaps, so this is a continuation, not a second attempt.
 */

export type UnfinishedPage = {
    pageNumber: number;
    text: string;
};

export default function UnfinishedScene({
    childId,
    storyId,
    title,
    reason,
    pages,
}: {
    childId: string;
    storyId: string;
    title: string | null;
    reason: string | null;
    pages: UnfinishedPage[];
}) {
    const router = useRouter();
    const trpc = useTRPC();

    const resume = useMutation(
        trpc.story.generate.mutationOptions({
            onSuccess: () => router.refresh(),
            onError: (error) => toast.error(error.message),
        }),
    );

    return (
        <main className="mx-auto flex max-w-2xl flex-1 flex-col items-center justify-center gap-6 px-6 py-16 text-center">
            <Mascot
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="size-28"
            />

            <div className="max-w-md">
                <h1 className="text-balance text-3xl sm:text-4xl">
                    {title
                        ? `${title} stopped partway`
                        : "This one stopped partway"}
                </h1>
                <p className="mt-2 text-muted-foreground">
                    {reason ?? "Pip put the pencil down."}{" "}
                    {pages.length === 1
                        ? "One page is already written."
                        : `${pages.length} pages are already written.`}{" "}
                    Carrying on keeps them.
                </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                    type="button"
                    onClick={() => resume.mutate({ childId, storyId })}
                    disabled={resume.isPending}
                    className={PRIMARY}
                >
                    {resume.isPending ? "Picking it up…" : "Finish this story"}
                </button>
                <Link
                    href="/stories/new"
                    className="font-display text-muted-foreground underline underline-offset-4"
                >
                    Try another story
                </Link>
            </div>

            <ol className="mt-4 w-full space-y-3 text-left">
                {pages.map((page) => (
                    <li
                        key={page.pageNumber}
                        className="rounded-xl border-2 border-ink/15 bg-card px-5 py-4"
                    >
                        <p className="font-display text-muted-foreground text-xs uppercase tracking-wide">
                            Page {page.pageNumber}
                        </p>
                        <p className="mt-1 text-pretty">{page.text}</p>
                    </li>
                ))}
            </ol>
        </main>
    );
}

const PRIMARY =
    "inline-flex items-center justify-center rounded-xl border-2 border-ink " +
    "bg-primary px-7 py-3.5 font-semibold text-base text-primary-foreground " +
    "shadow-[0_6px_0_0_var(--ink)] transition duration-base ease-gentle hover:-translate-y-1 " +
    "active:translate-y-0 disabled:translate-y-0 disabled:opacity-60";
