import { notFound } from "next/navigation";

import LibraryShelf from "@/components/library/library-shelf";
import { loadShelf } from "@/server/library";

export const metadata = {
    title: "Your library",
};

/** One Child's shelf. Switching Children is a link to another `childId`. */
export default async function ChildShelfPage({
    params,
}: {
    params: Promise<{ childId: string }>;
}) {
    const { childId } = await params;
    const shelf = await loadShelf(childId);

    // A Child this Guardian has no Guardianship over simply does not exist
    // here (the same answer `childProcedure` gives, S1).
    if (!shelf.child) {
        notFound();
    }

    return <LibraryShelf shelf={shelf} />;
}
