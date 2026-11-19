import Link from "next/link";

// ─── INTEGRATION POINT FOR W5'S READER (1 of 2: the import) ──────────────────
// Replace this import with W5's reusable page-turn reader and delete
// apps/web/src/components/library/book-reader-slot.tsx. W6 builds no reader.
import BookReaderSlot from "@/components/library/book-reader-slot";
// ─────────────────────────────────────────────────────────────────────────────
import RecordReread from "@/components/library/record-reread";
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
 * `RecordReread`). The reading itself belongs to W5's reader.
 */
export default async function ReadBookPage({
    params,
}: {
    params: Promise<{ childId: string; bookId: string }>;
}) {
    const { childId, bookId } = await params;
    const edition = await loadWebEdition(childId, bookId);

    return (
        <main className="min-h-svh bg-cream">
            <div className="mx-auto w-full max-w-5xl px-5 py-8 md:px-10">
                <Link
                    href={`/library/${childId}`}
                    className="font-display text-lg text-primary underline underline-offset-4"
                >
                    Back to the shelf
                </Link>

                <div className="mt-8">
                    {edition ? (
                        <>
                            <RecordReread childId={childId} bookId={bookId} />
                            {/* ─── INTEGRATION POINT FOR W5'S READER (2 of 2:
                                the render site). Same `edition` payload. ─── */}
                            <BookReaderSlot edition={edition} />
                        </>
                    ) : (
                        <NotReadableYet />
                    )}
                </div>
            </div>
        </main>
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
