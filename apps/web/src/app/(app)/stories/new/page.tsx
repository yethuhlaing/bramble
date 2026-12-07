import StoryFlow from "@/components/stories/story-flow";
import { createCaller, requireSession } from "@/server/session";
import type { HomeChild } from "@/types/home";
import type { GalleryScenario, ThreadSummary } from "@/types/stories";

export const metadata = {
    title: "Make a new story",
};

type FlowData = {
    children: HomeChild[];
    scenarios: GalleryScenario[];
    threads: ThreadSummary[];
};

/**
 * Reads the Children, the Template catalogue (`child.list`, `scenario.list`)
 * and every Conversation already under way.
 *
 * An empty catalogue is a real state and no longer a degraded one: Templates
 * are the second door, and the conversation that is the first door needs
 * none of them (ADR 0009). A failed read is a failure.
 */
async function loadFlow(): Promise<FlowData> {
    const session = await requireSession();
    const caller = await createCaller(session);
    const [children, scenarios] = await Promise.all([
        caller.child.list(),
        caller.scenario.list({}),
    ]);

    // Every Child's threads, so the opening screen can offer the way back
    // into one. There are a handful of Children at most, and `conversations`
    // is one indexed read each.
    const threads = (
        await Promise.all(
            children.map(async (child) => {
                // The Book door's own tellings: a Film thread is listed
                // under the Film door (ADR 0013).
                const rows = await caller.story.conversations({
                    childId: child.id,
                    form: "book",
                });
                return (
                    rows
                        // A telling that made its book, or that Crisis Routing
                        // closed, is not one to pick up: the first has its
                        // Story's own screen and the second is finished.
                        .filter(
                            (row) =>
                                row.status !== "started" &&
                                row.status !== "routed",
                        )
                        .map((row) => ({
                            ...row,
                            childId: child.id,
                            childName: child.name,
                        }))
                );
            }),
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

/**
 * `?situation=` carries what a Guardian typed into the Composer on the Home
 * (E17.1): the two front doors are one door, and the flow picks up the words
 * rather than asking for them twice. `?scenario=` is the Home's other door,
 * a quick-start Template; `?child=` names who it is for.
 *
 * This route is the *start* of a telling and holds no conversation of its
 * own. The moment one begins, the server opens a thread and the flow swaps
 * the URL for `/stories/new/[conversationId]` — the address that can be
 * returned to.
 */
export default async function NewStoryPage({
    searchParams,
}: {
    searchParams: Promise<{
        situation?: string;
        child?: string;
        scenario?: string;
    }>;
}) {
    const { situation, child, scenario } = await searchParams;
    const data = await loadFlow();

    return (
        <StoryFlow
            {...data}
            initialSituation={situation ?? ""}
            initialChildId={child ?? null}
            initialScenarioId={scenario ?? null}
        />
    );
}
