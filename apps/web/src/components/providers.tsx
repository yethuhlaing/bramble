"use client";

import { Toaster } from "@bramble/ui/components/sonner";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useState } from "react";

import { getQueryClient, makeTRPCClient, TRPCProvider } from "@/utils/trpc";

export default function Providers({ children }: { children: React.ReactNode }) {
    const queryClient = getQueryClient();
    const [trpcClient] = useState(makeTRPCClient);

    return (
        /*
         * The theme is a per-device choice, so it lives in this browser's
         * localStorage rather than on the account — a Guardian reading on a
         * phone in a dark bedroom and on a laptop in daylight wants two
         * different answers, and one stored on the server would fight them.
         * `defaultTheme="system"` means the first visit matches the device
         * and no choice has to be made before the product works.
         */
        <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
            storageKey="bramble-theme"
            // Browser copy as data block: silences React 19's script-tag warning.
            scriptProps={
                typeof window === "undefined"
                    ? undefined
                    : { type: "application/json" }
            }
        >
            <QueryClientProvider client={queryClient}>
                <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
                    {children}
                </TRPCProvider>
                <ReactQueryDevtools />
                <Toaster richColors />
            </QueryClientProvider>
        </ThemeProvider>
    );
}
