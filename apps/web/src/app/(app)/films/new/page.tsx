import StoryFlow from "@/components/stories/story-flow";
import { createCaller, requireSession } from "@/server/session";
import type { HomeChild } from "@/types/home";
import type { ThreadSummary } from "@/types/stories";

export const metadata = {
    title: "Make a new film",
};

type FlowData = {
    children: HomeChild[];
    threads: ThreadSummary[];
};

/**
 * The Film door (ADR 0013): the same flow as `/stories/new` with
 * `form="film"`. It reads the Children and every Film Conversation under
 * way — `story.conversations({ form: "film" })`, so a Book telling is never
 * offered here and a Film telling never there. The Template catalogue is
 * not read: a Film has no Templates.
 */
async function loadFlow(): Promise<FlowData> {
    const session = await requireSession();
    const caller = await createCaller(session);
    const children = await caller.child.list();

    const threads = (
        await Promise.all(
            children.map(async (child) => {
                const rows = await caller.story.conversations({
                    childId: child.id,
                    form: "film",
                });
                return rows
                    .filter(
                        (row) =>
                            row.status !== "started" &&
                            row.status !== "routed",
                    )
                    .map((row) => ({
                        ...row,
                        childId: child.id,
                        childName: child.name,
                    }));
            }),
        )
    )
        .flat()
        .sort(
            (a, b) =>
                new Date(b.updatedAt).getTime() -
                new Date(a.updatedAt).getTime(),
        );

    return { children, threads };
}

/**
 * `?situation=` carries what a Guardian typed on the Home; `?child=` names
 * who it is for. The moment the telling begins, `film.start` opens the
 * thread and the Story, and the flow swaps the URL for
 * `/films/new/[conversationId]`.
 */
export default async function NewFilmPage({
    searchParams,
}: {
    searchParams: Promise<{ situation?: string; child?: string }>;
}) {
    const { situation, child } = await searchParams;
    const data = await loadFlow();

    return (
        <StoryFlow
            {...data}
            scenarios={[]}
            form="film"
            initialSituation={situation ?? ""}
            initialChildId={child ?? null}
        />
    );
}
