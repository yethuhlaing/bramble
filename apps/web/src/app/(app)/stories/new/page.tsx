import StoryFlow from "@/components/stories/story-flow";
import { FIXTURE_CHILDREN, type HomeChild } from "@/fixtures/home";
import { FIXTURE_SCENARIOS, type GalleryScenario } from "@/fixtures/stories";
import { createCaller, requireSession } from "@/server/session";

export const metadata = {
    title: "Make a new story",
};

type FlowData = {
    children: HomeChild[];
    scenarios: GalleryScenario[];
    isFixture: boolean;
};

/**
 * Reads the real catalogue (`child.list`, `scenario.list`). Falls back to
 * fixtures only when the read fails or the catalogue is genuinely empty — a
 * shelf with no Scenarios on it is nothing to choose from, and there is no
 * second thing this screen could be. `?demo=1` forces the fixtures.
 */
async function loadFlow(): Promise<FlowData> {
    const session = await requireSession();
    try {
        const caller = await createCaller(session);
        const [children, scenarios] = await Promise.all([
            caller.child.list(),
            caller.scenario.list({}),
        ]);
        if (scenarios.length === 0) {
            return { children, scenarios: FIXTURE_SCENARIOS, isFixture: true };
        }
        return { children, scenarios, isFixture: false };
    } catch {
        return {
            children: FIXTURE_CHILDREN,
            scenarios: FIXTURE_SCENARIOS,
            isFixture: true,
        };
    }
}

/**
 * `?situation=` carries what a Guardian typed into the Composer on the Home
 * (E17.1): the two front doors are one door, and the flow picks up the words
 * rather than asking for them twice.
 */
export default async function NewStoryPage({
    searchParams,
}: {
    searchParams: Promise<{ demo?: string; situation?: string }>;
}) {
    const { demo, situation } = await searchParams;
    const data =
        demo === "1"
            ? {
                  children: FIXTURE_CHILDREN,
                  scenarios: FIXTURE_SCENARIOS,
                  isFixture: true,
              }
            : await loadFlow();

    return <StoryFlow {...data} initialSituation={situation ?? ""} />;
}
