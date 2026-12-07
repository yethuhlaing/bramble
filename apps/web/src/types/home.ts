import type { AppRouter } from "@bramble/api/routers/index";
import type { inferProcedureOutput } from "@trpc/server";

import type { GalleryScenario, ThreadSummary } from "@/types/stories";

/**
 * The shapes the signed-in surface renders: the Home (W3), the Library (W6)
 * and the profile builder (W4).
 *
 * Typed as the **router's own output**, so a change to `child.list` or
 * `library.listForChild` breaks the screens at compile time rather than at
 * render time.
 */

/**
 * Procedure outputs, not `inferRouterOutputs`: the Home reads through a
 * server-side caller, which returns real `Date`s, where the HTTP client would
 * see them serialised to strings (there is no transformer on the link).
 */
type ChildListOutput = inferProcedureOutput<AppRouter["child"]["list"]>;
type LibraryListOutput = inferProcedureOutput<
    AppRouter["library"]["listForChild"]
>;
type StoryListOutput = inferProcedureOutput<AppRouter["story"]["listForChild"]>;

/** One Child as the Home scene needs it (the full `child.list` row). */
export type HomeChild = ChildListOutput[number];

/** One Book on the shelf, tagged with the Child it belongs to. */
export type HomeBook = LibraryListOutput[number] & {
    childId: string;
};

/**
 * One Story that is not a Book yet — still being drawn, waiting to be looked
 * over, or stopped partway. A Book is finished and lives on the shelf; these
 * are the ones that still want something from the Guardian, and until they
 * are listed somewhere the only way back to one is a URL nobody kept.
 */
export type HomeStory = StoryListOutput[number];

/** What the Home scene renders. */
export type HomeData = {
    children: HomeChild[];
    books: HomeBook[];
    /** Stories still in flight: generating, in review, or stopped. */
    unfinished: HomeStory[];
    /** The live Template catalogue, for the quick starts under the Composer. */
    scenarios: GalleryScenario[];
    /** Film Conversations under way, listed under the Film door (ADR 0013). */
    filmThreads: ThreadSummary[];
};
