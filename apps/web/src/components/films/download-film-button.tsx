"use client";

import { Button } from "@bramble/ui/components/button";
import { toast } from "sonner";

/**
 * "Save the film": the same signed mp4 URL the player uses (FM7). The file
 * is Child content on a private bucket, and the signed URL already is the
 * permission, so this opens it rather than fetching and re-saving. A new
 * tab, with the same-tab fallback for a popup blocker, as the PDF button.
 */
export default function DownloadFilmButton({
    url,
    className,
    label = "Save the film",
}: {
    url: string | null;
    className?: string;
    label?: string;
}) {
    const open = () => {
        if (!url) {
            toast.error("The film's link is not ready. Try again in a moment.");
            return;
        }
        const opened = window.open(url, "_blank", "noopener");
        if (!opened) window.location.assign(url);
    };

    return (
        <Button
            variant="ghost"
            size="sm"
            onClick={open}
            disabled={!url}
            className={className}
        >
            {label}
        </Button>
    );
}
