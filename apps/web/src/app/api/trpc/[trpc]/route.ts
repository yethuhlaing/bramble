import { appRouter } from "@bramble/api/routers/index";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { NextRequest } from "next/server";

import { createContext } from "../../../../context";
import { tagRequest } from "../../../../observability";

function handler(req: NextRequest) {
    return fetchRequestHandler({
        endpoint: "/api/trpc",
        req,
        router: appRouter,
        createContext: async () => {
            const context = await createContext(req);
            // Everything thrown from here on is attributable to this request —
            // including a failure inside a job it published, which runs in its own
            // invocation minutes later and carries the same identifier.
            tagRequest(context.requestId);
            return context;
        },
        responseMeta: ({ ctx }) => ({
            headers: ctx?.requestId
                ? { "x-request-id": ctx.requestId }
                : undefined,
        }),
    });
}
export { handler as GET, handler as POST };
