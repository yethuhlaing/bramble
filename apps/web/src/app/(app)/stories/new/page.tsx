import StoryFlow from "@/components/stories/story-flow";
import { createCaller, requireSession } from "@/server/session";
import type { HomeChild } from "@/types/home";
import type { GalleryScenario } from "@/types/stories";

export const metadata = {
    title: "Make a new story",
};

type FlowData = {
    children: HomeChild[];
    scenarios: GalleryScenario[];
};

/**
 * Reads the Children and the Template catalogue (`child.list`,
 * `scenario.list`). An empty catalogue is a real state and no longer a
 * degraded one: Templates are the second door, and the conversation that is
 * the first door needs none of them (ADR 0009). A failed read is a failure.
 */
async function loadFlow(): Promise<FlowData> {
    const session = await requireSession();
    const caller = await createCaller(session);
    const [children, scenarios] = await Promise.all([
        caller.child.list(),
        caller.scenario.list({}),
    ]);
    return { children, scenarios };
}

/**
 * `?situation=` carries what a Guardian typed into the Composer on the Home
 * (E17.1): the two front doors are one door, and the flow picks up the words
 * rather than asking for them twice.
 */
export default async function NewStoryPage({
    searchParams,
}: {
    searchParams: Promise<{ situation?: string }>;
}) {
    const { situation } = await searchParams;
    const data = await loadFlow();

    return <StoryFlow {...data} initialSituation={situation ?? ""} />;
}
