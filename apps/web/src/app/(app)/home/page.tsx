import Dashboard from "@/components/home/dashboard";
import type { HomeBook, HomeData, HomeStory } from "@/types/home";
import { createCaller, requireSession } from "@/server/session";

export const metadata = {
    title: "Home",
};

/**
 * Statuses that still want something from the Guardian. `draft` is left out
 * because an unsent Story belongs to `/stories/new`, and `finalised` because
 * that is a Book and the Library already has it.
 */
const UNFINISHED = new Set(["generating", "ready_for_review", "failed"]);

/**
 * Reads the real routers (`child.list`, `library.listForChild`,
 * `scenario.list`). A Guardian
 * with no Children is a real state with its own scene; a failed read is a
 * failure, and is raised as one.
 */
async function loadHome(): Promise<HomeData> {
    const session = await requireSession();
    const caller = await createCaller(session);
    const [children, scenarios] = await Promise.all([
        caller.child.list(),
        caller.scenario.list({}),
    ]);

    const books: HomeBook[] = (
        await Promise.all(
            children.map(async (child) =>
                (
                    await caller.library.listForChild({
                        childId: child.id,
                    })
                ).map((book) => ({ ...book, childId: child.id })),
            ),
        )
    )
        .flat()
        // Newest first: the shelf is one strip across every Child, and
        // the whole list travels so the per-Child tallies stay honest.
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    // Everything that is not a Book yet. Without this the only route
    // back to a Story being drawn is the tab it was started in: the
    // Library holds finalised Books alone, so a closed laptop lost it.
    const unfinished: HomeStory[] = (
        await Promise.all(
            children.map((child) =>
                caller.story.listForChild({ childId: child.id }),
            ),
        )
    )
        .flat()
        .filter((story) => UNFINISHED.has(story.status))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

    return { children, books, unfinished, scenarios };
}

export default async function HomePage() {
    return <Dashboard {...await loadHome()} />;
}
