"use client";

import { Toaster } from "@bramble/ui/components/sonner";
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { useState } from "react";

import { ThemeProvider } from "@/components/theme-provider";
import { getQueryClient, makeTRPCClient, TRPCProvider } from "@/utils/trpc";

export default function Providers({ children }: { children: React.ReactNode }) {
    const queryClient = getQueryClient();
    const [trpcClient] = useState(makeTRPCClient);

    return (
        <ThemeProvider>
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
