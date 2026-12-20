import type { AppRouter } from "@bramble/api/routers/index";
import type { inferProcedureOutput } from "@trpc/server";

/**
 * The shapes the signed-in surface renders: the Home (W3), the Library (W6)
 * and the profile builder (W4).
 *
 * Typed as the **router's own output**, so a change to `child.list` or
 * `library.listForChild` breaks the screens at compile time rather than at
 * render time.
 */

/**
 * Procedure outputs, not `inferRouterOutputs`: the pages read through a
 * server-side caller, which returns real `Date`s, where the HTTP client would
 * see them serialised to strings (there is no transformer on the link).
 */
type ChildListOutput = inferProcedureOutput<AppRouter["child"]["list"]>;
type LibraryListOutput = inferProcedureOutput<
    AppRouter["library"]["listForChild"]
>;

/** One Child as the Home and the Library need it (the full `child.list` row). */
export type HomeChild = ChildListOutput[number];

/** One Book on the shelf, tagged with the Child it belongs to. */
export type HomeBook = LibraryListOutput[number] & {
    childId: string;
};
