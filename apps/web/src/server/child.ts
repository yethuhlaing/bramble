import type { ChildView } from "@/components/children/draft";
import { createCaller, requireSession } from "@/server/session";

/**
 * Reading one Child for the profile builder (W4).
 *
 * Same shape as W3's Home read and W6's `server/library.ts`: the real router
 * first, through the Guardian's own caller, so a stranger's `childId` is a
 * NOT_FOUND from `childProcedure` rather than a blank screen.
 *
 * The one deliberate difference from those two: **no fixture fallback**. The
 * Home and the Library can show example Children when the domain is
 * unreachable, because looking at a made-up shelf costs nothing. The builder
 * saves, so a fixture Child here would hand a Guardian a form that cannot
 * possibly succeed. Unreachable means "we can't find them", and says so.
 */
export async function loadChild(childId: string): Promise<ChildView | null> {
    const session = await requireSession();

    try {
        const caller = await createCaller(session);
        return await caller.child.get({ childId });
    } catch {
        return null;
    }
}
