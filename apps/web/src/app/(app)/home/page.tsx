import StoryFlow from "@/components/stories/story-flow";
import { loadDesk } from "@/server/home";

export const metadata = {
    title: "Home",
};

/**
 * The Home is the Conversation: one Composer with the Child named inside
 * it, the desk of open tellings beside it, a few Templates under it. The
 * shelf and "read again" live in the Library.
 *
 * `?situation=`, `?child=` and `?scenario=` are what the old "new story" and
 * "new film" links carried; they are redirected here with their query, so
 * a saved link still opens on the right Child with its words in the box.
 *
 * This route is the *start* of a telling and holds no conversation of its
 * own. The moment one begins, the server opens a thread and the flow swaps
 * the URL for `/home/[conversationId]` — the address that can be returned
 * to.
 */
export default async function HomePage({
    searchParams,
}: {
    searchParams: Promise<{
        situation?: string;
        child?: string;
        scenario?: string;
    }>;
}) {
    const { situation, child, scenario } = await searchParams;
    const data = await loadDesk();

    return (
        <StoryFlow
            {...data}
            initialSituation={situation ?? ""}
            initialChildId={child ?? null}
            initialScenarioId={scenario ?? null}
        />
    );
}
