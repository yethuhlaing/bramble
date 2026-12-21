"use client";

import { ThreadList } from "./thread-list";
import type { ThreadSummary } from "@/types/stories";

/**
 * The Workbench: the frame the Conversation and the Blueprint share.
 *
 * They used to be two stages of one machine — reaching the Blueprint
 * unmounted the Conversation, and the way back unmounted the Blueprint
 * with no way forward again. That was wrong twice. A Guardian was marched
 * off the screen they were typing on the moment an agent decided it had
 * heard enough, and once they stepped back to say one more thing the plan
 * they had just read was gone until the page was reloaded.
 *
 * They are two **views of one thread**, so both are mounted at once and
 * neither is ever thrown away. On a wide screen they sit side by side: the
 * talking on the left, the plan on the right as it is drawn. On a phone
 * there is no room for two, so they are two tabs over the same state —
 * switching costs nothing, keeps the draft in the box and the scroll
 * position in the transcript, and is always available in both directions.
 *
 * Conversations — every other telling — is a rail beside them while there
 * is room for it, and a drawer at the head of the screen when the plan has
 * taken the room. It is drawn only when `desk` is non-empty, and the caller
 * empties it once a telling has been picked: the list is a way in, not a
 * standing offer to leave the thing just opened.
 */

export type WorkbenchView = "talk" | "plan";

export function Workbench({
    desk,
    view,
    onView,
    /** Whether there is a plan to show at all: the second view's gate. */
    planOpen,
    talk,
    plan,
}: {
    desk: ThreadSummary[];
    view: WorkbenchView;
    onView: (view: WorkbenchView) => void;
    planOpen: boolean;
    talk: React.ReactNode;
    plan: React.ReactNode;
}) {
    // With the plan open the rail gives up its column to it and becomes a
    // drawer, unless the screen is wide enough for all three.
    const railAt = planOpen ? "2xl:block" : "lg:block";
    const drawerUntil = planOpen ? "2xl:hidden" : "lg:hidden";

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            {desk.length > 0 ? (
                <details
                    className={`border-b border-hairline px-5 py-3 ${drawerUntil}`}
                >
                    <summary className="type-small cursor-pointer font-medium text-ink-2">
                        Conversations ({desk.length})
                    </summary>
                    <div className="pt-3">
                        <ThreadList threads={desk} withChildName title="" />
                    </div>
                </details>
            ) : null}

            {/* The two views, named, on a screen that can only hold one. */}
            {planOpen ? (
                <div className="flex shrink-0 justify-center border-b border-hairline px-5 py-2 lg:hidden">
                    <div
                        role="tablist"
                        aria-label="This telling"
                        className="grid w-full max-w-xs grid-cols-2 rounded-full bg-canvas-deep p-1"
                    >
                        <ViewTab
                            label="Talk"
                            selected={view === "talk"}
                            onSelect={() => onView("talk")}
                        />
                        <ViewTab
                            label="The plan"
                            selected={view === "plan"}
                            onSelect={() => onView("plan")}
                        />
                    </div>
                </div>
            ) : null}

            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
                <div
                    className={`min-h-0 flex-1 flex-col lg:flex ${
                        !planOpen || view === "talk" ? "flex" : "hidden"
                    }`}
                >
                    {talk}
                </div>

                {planOpen ? (
                    <div
                        className={`min-h-0 flex-1 flex-col overflow-y-auto lg:flex lg:w-[26rem] lg:flex-none lg:border-l lg:border-hairline xl:w-[30rem] 2xl:w-[38rem] ${
                            view === "plan" ? "flex" : "hidden"
                        }`}
                    >
                        {plan}
                    </div>
                ) : null}

                {desk.length > 0 ? (
                    <aside
                        className={`hidden w-80 shrink-0 overflow-y-auto border-l border-hairline px-5 py-8 ${railAt}`}
                    >
                        <ThreadList threads={desk} withChildName limit={12} />
                    </aside>
                ) : null}
            </div>
        </div>
    );
}

function ViewTab({
    label,
    selected,
    onSelect,
}: {
    label: string;
    selected: boolean;
    onSelect: () => void;
}) {
    return (
        <button
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={onSelect}
            className={`h-8 cursor-pointer rounded-full px-5 text-[14px] font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-sage ${
                selected
                    ? "bg-paper text-ink shadow-sm"
                    : "text-ink-2 hover:text-ink"
            }`}
        >
            {label}
        </button>
    );
}
