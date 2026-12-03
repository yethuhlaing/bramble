import type { AppRouter } from "@bramble/api/routers/index";
import {
    environmentManager,
    QueryCache,
    QueryClient,
} from "@tanstack/react-query";
import {
    createTRPCClient,
    httpBatchLink,
    httpSubscriptionLink,
    splitLink,
} from "@trpc/client";
import { createTRPCContext } from "@trpc/tanstack-react-query";
import { toast } from "sonner";

export const { TRPCProvider, useTRPC, useTRPCClient } =
    createTRPCContext<AppRouter>();

function makeQueryClient() {
    return new QueryClient({
        queryCache: new QueryCache({
            onError: (error, query) => {
                toast.error(error.message, {
                    action: {
                        label: "retry",
                        onClick: () => {
                            query.invalidate();
                        },
                    },
                });
            },
        }),
    });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient() {
    if (environmentManager.isServer()) {
        return makeQueryClient();
    }

    browserQueryClient ??= makeQueryClient();
    return browserQueryClient;
}

/**
 * Two links, split by operation type.
 *
 * `story.converseStream` is a subscription over server-sent events: the
 * agent's reply arrives a phrase at a time, and the connection ends when
 * the server's generator returns. It used to be a streamed mutation over
 * the batch-stream link, which buffered the reply into one piece and left
 * an unhandled `AbortError` behind every time it closed. Everything else
 * is a plain batched request, exactly as before.
 */
export function makeTRPCClient() {
    return createTRPCClient<AppRouter>({
        links: [
            splitLink({
                condition: (op) => op.type === "subscription",
                true: httpSubscriptionLink({
                    url: "/api/trpc",
                    // Same origin, so the session cookie rides along; this
                    // only matters if the API is ever served elsewhere.
                    eventSourceOptions: { withCredentials: true },
                }),
                false: httpBatchLink({
                    url: "/api/trpc",
                    fetch(url, options) {
                        return fetch(url, {
                            ...options,
                            credentials: "include",
                        });
                    },
                }),
            }),
        ],
    });
}
