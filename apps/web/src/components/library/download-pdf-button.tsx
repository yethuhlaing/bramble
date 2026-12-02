"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

/**
 * "Save as PDF" (ADR 0012). One button, one file: `edition.download` hands
 * back a short-lived signed URL to the screen PDF, rendering it first if
 * the Finalise job has not got to it, and the browser opens it. A free-tier
 * Book's PDF is complete and watermarked (ADR 0004), never withheld.
 *
 * The URL is opened in a new tab rather than fetched and re-saved: the file
 * is Child content on a private bucket, and a signed URL already is the
 * permission.
 */
export default function DownloadPdfButton({
    childId,
    bookId,
    className,
    label = "Save as PDF",
}: {
    childId: string;
    bookId: string;
    className?: string;
    label?: string;
}) {
    const trpc = useTRPC();
    const download = useMutation(
        trpc.edition.download.mutationOptions({
            onSuccess: ({ url }) => {
                if (!url) {
                    toast.error(
                        "The PDF is not ready yet. Try again in a moment.",
                    );
                    return;
                }
                const opened = window.open(url, "_blank", "noopener");
                if (!opened) {
                    // A popup blocker: fall back to the same tab.
                    window.location.assign(url);
                }
            },
            onError: (error) => toast.error(error.message),
        }),
    );

    return (
        <button
            type="button"
            onClick={() => download.mutate({ childId, bookId })}
            disabled={download.isPending}
            aria-busy={download.isPending}
            className={
                className ??
                "sketch-btn bg-card px-4 py-2 text-sm outline-hidden disabled:pointer-events-none disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring"
            }
        >
            {download.isPending ? "Making the PDF…" : label}
        </button>
    );
}
