import Link from "next/link";

import DownloadPdfButton from "@/components/library/download-pdf-button";
import { ReadAlongButton } from "@/components/library/read-along";
import RecordReread from "@/components/library/record-reread";
import ReviseButton from "@/components/library/revise-button";
import { PictureBookReader } from "@/components/reader/picture-book-reader";
import { loadWebEdition } from "@/server/edition";

export const metadata = {
    title: "Reading",
};

/**
 * Opening a Book from the shelf. The route carries the Child because the
 * Library belongs to the Child (ADR 0001) and every read of it goes through
 * `childProcedure`.
 *
 * The Web Edition (S11) is read, and the open is counted as a re-read (S13,
 * from the browser — see `RecordReread`). Beside the PDF sits the Book's
 * other Edition, the Read-Along (SM8), asked for in a Voice. The reading itself is W5's `PictureBookReader`, the one
 * page-turn reader — a Book reads exactly as the Preview did, because it is
 * the same component on the same payload shape.
 */
export default async function ReadBookPage({
    params,
}: {
    params: Promise<{ childId: string; bookId: string }>;
}) {
    const { childId, bookId } = await params;
    const edition = await loadWebEdition(childId, bookId);

    if (!edition) {
        return (
            <main className="min-h-svh bg-canvas">
                <div className="mx-auto w-full max-w-5xl px-5 py-8 md:px-10">
                    <BackToShelf childId={childId} />
                    <div className="mt-8">
                        <NotReadableYet />
                    </div>
                </div>
            </main>
        );
    }

    return (
        <main className="relative h-svh overflow-hidden bg-canvas">
            <RecordReread childId={childId} bookId={bookId} />
            {/*
                The reader is full-bleed by design (the art IS the page), so
                the way back floats over it rather than sitting in a header
                band above it.
            */}
            <div className="absolute top-4 left-4 z-20">
                <BackToShelf childId={childId} />
            </div>
            {/* Wraps under itself on a phone rather than running into the
                way back on the left. */}
            <div className="absolute top-4 right-4 z-20 flex max-w-[calc(100%-11rem)] flex-wrap justify-end gap-2">
                <ReviseButton childId={childId} bookId={bookId} />
                <DownloadPdfButton
                    childId={childId}
                    bookId={bookId}
                    className="glass text-ink"
                />
                <ReadAlongButton
                    childId={childId}
                    bookId={bookId}
                    title={edition.title}
                    format={edition.format}
                    watermark={edition.watermark}
                    className="glass text-ink"
                />
            </div>
            <PictureBookReader
                title={edition.title}
                coverUrl={edition.coverUrl}
                format={edition.format}
                dedication={edition.dedication}
                pages={edition.pages}
                watermark={edition.watermark}
                spread
            />
        </main>
    );
}

function BackToShelf({ childId }: { childId: string }) {
    return (
        <Link
            href={`/library/${childId}`}
            className="rounded-full border-2 border-ink bg-paper/90 px-4 py-2 font-semibold text-sm text-ink shadow-[0_3px_0_0_var(--ink)]"
        >
            Back to the shelf
        </Link>
    );
}

/**
 * The Book exists but its web Edition could not be read or rendered (S11).
 * Rare since ADR 0012: the Edition is rendered at Finalise and, failing
 * that, on the spot when the Book is opened — so this is a real error, not
 * a wait.
 */
function NotReadableYet() {
    return (
        <div className="mx-auto max-w-md text-center">
            <h1 className="text-2xl">This Book could not be opened</h1>
            <p className="mt-2 text-muted-foreground">
                Something went wrong making its reading copy. Try again in a
                moment; the Book itself is safe on the shelf.
            </p>
        </div>
    );
}
