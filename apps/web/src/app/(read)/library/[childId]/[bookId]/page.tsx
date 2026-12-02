import Link from "next/link";

import RecordReread from "@/components/library/record-reread";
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
 * Two things happen here and nothing else: the Web Edition (S11) is read, and
 * the open is counted as a re-read (S13, from the browser — see
 * `RecordReread`). The reading itself is W5's `PictureBookReader`, the one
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
            <main className="min-h-svh bg-cream">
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
        <main className="relative h-svh overflow-hidden bg-cream">
            <RecordReread childId={childId} bookId={bookId} />
            {/*
                The reader is full-bleed by design (the art IS the page), so
                the way back floats over it rather than sitting in a header
                band above it.
            */}
            <div className="absolute top-4 left-4 z-20">
                <BackToShelf childId={childId} />
            </div>
            <PictureBookReader
                title={edition.title}
                coverUrl={edition.coverUrl}
                dedication={edition.dedication}
                pages={edition.pages}
                watermark={edition.watermark}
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

/** The Book exists but its Web Edition has not been rendered (S11). */
function NotReadableYet() {
    return (
        <div className="mx-auto max-w-md text-center">
            <h1 className="text-2xl">This Book is not ready to read yet</h1>
            <p className="mt-2 text-muted-foreground">
                Its web edition has not been made. Try again in a moment.
            </p>
        </div>
    );
}
