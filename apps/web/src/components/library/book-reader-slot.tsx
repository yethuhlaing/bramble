import type { WebEdition } from "@/server/edition";

/**
 * ⚠️ TEMPORARY — this is the seat W5's page-turn reader sits in.
 *
 * W6 deliberately does NOT build a reader: Preview (W5) owns the one reusable
 * page-turn reader, and a Book opened from the Library reads in that same
 * component. Until it lands, this renders the Web Edition (S11) plainly so
 * the route is not a dead end.
 *
 * To wire the real reader, change the single import and the single render
 * site in
 *   apps/web/src/app/(app)/library/[childId]/[bookId]/page.tsx
 * and delete this file. The payload passed in is `edition.web`'s output —
 * the same payload W5's Preview reads.
 */
export default function BookReaderSlot({
    edition,
}: {
    edition: WebEdition;
}) {
    return (
        <article className="mx-auto flex w-full max-w-2xl flex-col gap-8">
            <header className="text-center">
                <h1 className="text-3xl md:text-4xl">
                    {edition.title ?? "Untitled story"}
                </h1>
                {edition.dedication ? (
                    <p className="mt-2 text-muted-foreground italic">
                        {edition.dedication}
                    </p>
                ) : null}
                {edition.watermark ? (
                    <p className="mt-3 inline-block rounded-full border-2 border-ink bg-accent px-4 py-1 font-display text-sm">
                        Free preview
                    </p>
                ) : null}
            </header>

            {edition.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    src={edition.coverUrl}
                    alt=""
                    className="w-full rounded-3xl border-2 border-ink shadow-[0_6px_0_0_var(--ink)]"
                />
            ) : null}

            {edition.pages.map((page) => (
                <section
                    key={page.pageNumber}
                    className="rounded-3xl border-2 border-ink bg-paper p-5 shadow-[0_6px_0_0_var(--ink)]"
                >
                    {page.artUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={page.artUrl}
                            alt=""
                            className="mb-4 w-full rounded-2xl border-2 border-ink"
                        />
                    ) : null}
                    <p className="text-lg leading-relaxed">{page.text}</p>
                </section>
            ))}
        </article>
    );
}
