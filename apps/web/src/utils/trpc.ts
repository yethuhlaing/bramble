import type { AppRouter } from "@bramble/api/routers/index";
import {
    environmentManager,
    QueryCache,
    QueryClient,
} from "@tanstack/react-query";
import { createTRPCClient, httpBatchStreamLink } from "@trpc/client";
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
 * The streaming batch link, not the plain one.
 *
 * `story.converseStream` is an async generator: the agent's reply arrives a
 * phrase at a time, and a batching link that waited for the whole response
 * would hand it over in one piece with the waiting still in it. Every other
 * procedure behaves exactly as before.
 */
export function makeTRPCClient() {
    return createTRPCClient<AppRouter>({
        links: [
            httpBatchStreamLink({
                url: "/api/trpc",
                fetch(url, options) {
                    return fetch(url, {
                        ...options,
                        credentials: "include",
                    });
                },
            }),
        ],
    });
}
