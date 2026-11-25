import { redirect } from "next/navigation";

import LibraryShelf from "@/components/library/library-shelf";
import { loadChildren } from "@/server/library";

export const metadata = {
    title: "Your library",
};

/**
 * `/library` is the door the Home's bookshelf points at. The Library itself
 * always belongs to one Child, so this route just opens the first shelf;
 * `/library/[childId]` is the real screen, and the character cards there
 * switch between shelves.
 */
export default async function LibraryPage() {
    const { children, isFixture } = await loadChildren();

    const first = children[0];
    if (first) {
        redirect(`/library/${first.id}`);
    }

    // No Children yet: there is no shelf to open, so the empty shelf invites
    // the profile that has to come first.
    return (
        <LibraryShelf
            shelf={{
                children,
                child: null,
                books: [],
                bookCounts: {},
                isFixture,
            }}
        />
    );
}
