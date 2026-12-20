"use client";

import { Button } from "@bramble/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

/**
 * "Keep editing" on a Book (ADR 0012): opens a Revision — a new Story
 * cloned from this Book's frozen pages, with the conversation that made it
 * — and takes the Guardian to its Preview, where the editing conversation
 * continues. The Book itself never changes (ADR 0002).
 */
export default function ReviseButton({
    childId,
    bookId,
    className,
}: {
    childId: string;
    bookId: string;
    className?: string;
}) {
    const trpc = useTRPC();
    const router = useRouter();
    const revise = useMutation(
        trpc.story.revise.mutationOptions({
            onSuccess: (cloned) => {
                router.push(`/stories/${cloned.id}?child=${childId}`);
            },
            onError: (error) => toast.error(error.message),
        }),
    );
    return (
        <Button
            variant="outline"
            size="sm"
            onClick={() => revise.mutate({ childId, bookId })}
            disabled={revise.isPending}
            className={className}
        >
            {revise.isPending ? "Opening a copy…" : "Keep editing"}
        </Button>
    );
}
