import Link from "next/link";

import ProfileBuilder from "@/components/children/profile-builder";
import { loadChild } from "@/server/child";

export const metadata = {
    title: "A character",
};

/**
 * An existing Child, reached from their card on the Home (W3). The same
 * builder, opened on the review step: a Guardian coming back usually wants to
 * change one thing, not answer ten questions again.
 *
 * The read goes through `server/child.ts`, which follows W3's and W6's
 * contract: the real router, through the Guardian's own caller, so a
 * stranger's childId is a NOT_FOUND here rather than a blank screen.
 */
export default async function ChildProfilePage({
    params,
}: {
    params: Promise<{ childId: string }>;
}) {
    const { childId } = await params;
    const child = await loadChild(childId);

    if (!child) {
        return <ChildNotFound />;
    }

    return <ProfileBuilder child={child} />;
}

function ChildNotFound() {
    return (
        <main className="mx-auto flex max-w-xl flex-1 flex-col justify-center gap-4 px-6 py-16">
            <h1 className="text-3xl">We can't find that character</h1>
            <p className="text-muted-foreground">
                They may have been deleted, or they belong to another guardian's
                room.
            </p>
            <Link
                href="/children"
                className="font-display text-lg text-primary underline underline-offset-4"
            >
                Back to the characters
            </Link>
        </main>
    );
}
