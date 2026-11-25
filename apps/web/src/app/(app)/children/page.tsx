import { PlusMark } from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";

import { bookCountLabel, CharacterCard } from "@/components/character-card";
import {
    PageHeading,
    PageShell,
    SquiggleWord,
} from "@/components/chrome/page";
import { createCaller, requireSession } from "@/server/session";
import { FIXTURE_HOME, type HomeChild } from "@/fixtures/home";

export const metadata = {
    title: "Your kids",
};

/**
 * The cast.
 *
 * The sidebar needs a page behind "Characters", and the Home's row of cards
 * is not it — that row is a prompt ("who is tonight's about?"), this is the
 * register. One card per Child, their Book tally underneath, and the way to
 * add another. Opening a card opens their profile in the builder.
 *
 * Same read contract as the Home and the Library: the real router first,
 * fixtures only when the read *fails*, never to paper over an empty cast.
 */
async function loadCast(): Promise<{
    children: HomeChild[];
    counts: Record<string, number>;
    isFixture: boolean;
}> {
    const session = await requireSession();

    try {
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
        return { children, counts, isFixture: false };
    } catch {
        return {
            children: FIXTURE_HOME.children,
            counts: Object.fromEntries(
                FIXTURE_HOME.children.map((child) => [
                    child.id,
                    FIXTURE_HOME.books.filter((b) => b.childId === child.id)
                        .length,
                ]),
            ),
            isFixture: true,
        };
    }
}

export default async function ChildrenPage() {
    const { children, counts, isFixture } = await loadCast();

    return (
        <PageShell>
            <PageHeading
                kicker="The reason you're here —"
                title={
                    <>
                        <SquiggleWord>Your kids</SquiggleWord>
                    </>
                }
                note={
                    isFixture
                        ? "Showing example kids."
                        : children.length === 0
                          ? "Nobody on the page yet."
                          : "Everyone you make stories for."
                }
                actions={
                    <Link
                        href="/children/new"
                        className="sketch-btn sketch-btn-solid h-12 gap-2 px-5 text-base"
                    >
                        <PlusMark className="size-5" />
                        Add a kid
                    </Link>
                }
            />

            {children.length === 0 ? (
                <p className="text-muted-foreground border-rule rounded-lg border-2 border-dashed p-6">
                    Add your kid: their name, their people, what they are into
                    right now. Every story you make is built around one of
                    them.
                </p>
            ) : (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {children.map((child) => (
                        <li key={child.id}>
                            <CharacterCard
                                child={child}
                                href={`/children/${child.id}` as Route}
                                caption={bookCountLabel(counts[child.id] ?? 0)}
                                ariaLabel={`Open ${child.name}'s profile`}
                            />
                        </li>
                    ))}
                </ul>
            )}
        </PageShell>
    );
}
