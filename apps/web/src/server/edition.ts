import type { AppRouter } from "@cartoon/api/routers/index";
import type { inferProcedureOutput } from "@trpc/server";

import { createCaller, requireSession } from "@/server/session";

/**
 * The Web Edition of one Book (S11), as the reader consumes it: title,
 * dedication, Parent Letter and pages whose art is already signed. W5's
 * Preview reads exactly this shape, which is why a Book from the Library can
 * open in the same reader.
 */
export type WebEdition = inferProcedureOutput<AppRouter["edition"]["web"]>;

/**
 * Null when this Book has no Web Edition rendered yet (or the payload is
 * gone) — a real state with its own screen, not an error page.
 */
export async function loadWebEdition(
    childId: string,
    bookId: string,
): Promise<WebEdition | null> {
    const session = await requireSession();
    try {
        const caller = await createCaller(session);
        return await caller.edition.web({ childId, bookId });
    } catch {
        return null;
    }
}
