"use client";

import { Button } from "@bramble/ui/components/button";
import { Card } from "@bramble/ui/components/card";
import { LabelText } from "@bramble/ui/components/label-text";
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
            <div className="max-w-md">
                <h1 className="type-h1">
                    {title
                        ? `${title} stopped partway`
                        : "This one stopped partway"}
                </h1>
                <p className="mt-3 text-ink-2">
                    {reason ?? "The drawing desk stopped."}{" "}
                    {pages.length === 1
                        ? "One page is already written."
                        : `${pages.length} pages are already written.`}{" "}
                    Carrying on keeps them.
                </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                    size="lg"
                    onClick={() => resume.mutate({ childId, storyId })}
                    disabled={resume.isPending}
                >
                    {resume.isPending ? "Picking it up…" : "Finish this story"}
                </Button>
                <Button
                    variant="ghost"
                    size="lg"
                    render={<Link href="/home" />}
                >
                    Try another story
                </Button>
            </div>

            <ol className="mt-4 w-full space-y-3 text-left">
                {pages.map((page) => (
                    <li key={page.pageNumber}>
                        <Card className="gap-1">
                            <LabelText>Page {page.pageNumber}</LabelText>
                            <p className="text-pretty">{page.text}</p>
                        </Card>
                    </li>
                ))}
            </ol>
        </main>
    );
}
