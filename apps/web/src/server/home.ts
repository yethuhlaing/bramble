import { createCaller, requireSession } from "@/server/session";
import type { HomeChild } from "@/types/home";
import type { GalleryScenario, ThreadSummary } from "@/types/stories";

/**
 * Reading the Home: the Children, the Template catalogue and the desk —
 * every open telling of every Child, Book and Film together, newest first.
 *
 * One `story.conversations` read per Child, with no Form filter: a telling
 * is not a Book or a Film until the Blueprint. A thread that made its
 * Story, or that Crisis Routing closed, is not on the desk: the first has
 * its Story's own screen and the second is finished.
 */
export async function loadDesk(): Promise<{
    children: HomeChild[];
    scenarios: GalleryScenario[];
    threads: ThreadSummary[];
}> {
    const session = await requireSession();
    const caller = await createCaller(session);
    const [children, scenarios] = await Promise.all([
        caller.child.list(),
        caller.scenario.list({}),
    ]);

    const threads = (
        await Promise.all(
            children.map(async (child) =>
                (await caller.story.conversations({ childId: child.id }))
                    .filter(
                        (row) =>
                            row.status !== "started" && row.status !== "routed",
                    )
                    .map((row) => ({
                        ...row,
                        childId: child.id,
                        childName: child.name,
                    })),
            ),
        )
    )
        .flat()
        .sort(
            (a, b) =>
                new Date(b.updatedAt).getTime() -
                new Date(a.updatedAt).getTime(),
        );

    return { children, scenarios, threads };
}
