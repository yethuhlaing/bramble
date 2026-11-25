import Dashboard from "@/components/home/dashboard";
import {
    FIXTURE_HOME,
    type HomeBook,
    type HomeData,
    type HomeStory,
} from "@/fixtures/home";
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
 * Reads the real routers (`child.list`, `library.listForChild`), and falls
 * back to fixtures only when that read *fails* — a Guardian with no Children
 * is a real state with its own scene, not a hole to paper over. `?demo=1`
 * forces the fixture scene so W4–W7 can design against a populated Home.
 */
async function loadHome(): Promise<HomeData> {
    const session = await requireSession();

    try {
        const caller = await createCaller(session);
        const children = await caller.child.list();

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

        return { children, books, unfinished, isFixture: false };
    } catch {
        // The Home must render even when the domain behind it is unreachable;
        // a signed-in Guardian staring at a stack trace is the worse failure.
        return FIXTURE_HOME;
    }
}

export default async function HomePage({
    searchParams,
}: {
    searchParams: Promise<{ demo?: string }>;
}) {
    const { demo } = await searchParams;
    const home = demo === "1" ? FIXTURE_HOME : await loadHome();

    return <Dashboard {...home} />;
}
