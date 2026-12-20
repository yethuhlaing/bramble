import { Button } from "@bramble/ui/components/button";
import { Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { bookCountLabel, CharacterCard } from "@/components/character-card";
import { PageHeading, PageShell } from "@/components/chrome/page";
import { createCaller, requireSession } from "@/server/session";
import type { HomeChild } from "@/types/home";

export const metadata = {
    title: "Your kids",
};

/**
 * The cast: Profiles, and nothing else.
 *
 * One card per Child, their age band and Book tally underneath, and the way
 * to add another. Opening a card opens their profile in the builder.
 * Nothing here starts a telling: the Home asks who tonight is for, inside
 * its Composer, and this page is the register.
 */
async function loadCast(): Promise<{
    children: HomeChild[];
    counts: Record<string, number>;
}> {
    const session = await requireSession();
    const caller = await createCaller(session);
    const children = await caller.child.list();
    const counts = Object.fromEntries(
        await Promise.all(
            children.map(async (child) => {
                const books = await caller.library.listForChild({
                    childId: child.id,
                });
                return [child.id, books.length] as const;
            }),
        ),
    );
    return { children, counts };
}

export default async function ChildrenPage() {
    const { children, counts } = await loadCast();

    return (
        <PageShell>
            <PageHeading
                kicker="Kids"
                title="Your kids"
                note={
                    children.length === 0
                        ? "Nobody on the page yet."
                        : "Everyone you make stories for."
                }
                actions={
                    <Button render={<Link href="/children/new" />}>
                        <Plus />
                        Add a kid
                    </Button>
                }
            />

            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {children.map((child) => (
                    <li key={child.id}>
                        <CharacterCard
                            child={child}
                            href={`/children/${child.id}` as Route}
                            caption={`Age ${child.ageBand} · ${bookCountLabel(counts[child.id] ?? 0).toLowerCase()}`}
                            ariaLabel={`Edit ${child.name}'s profile`}
                        />
                    </li>
                ))}
                <li>
                    <Link
                        href="/children/new"
                        className="flex h-full min-h-28 items-center justify-center gap-2 rounded-2xl border border-dashed border-hairline text-[14px] font-medium text-ink-2 outline-hidden transition-colors hover:bg-canvas-deep hover:text-ink focus-visible:ring-2 focus-visible:ring-sage"
                    >
                        <Plus className="size-4" />
                        {children.length === 0
                            ? "Add your first kid"
                            : "Add another"}
                    </Link>
                </li>
            </ul>
        </PageShell>
    );
}
