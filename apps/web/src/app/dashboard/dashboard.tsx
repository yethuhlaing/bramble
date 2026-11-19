"use client";
import { Button } from "@cartoon/ui/components/button";
import type { models } from "@polar-sh/sdk/2026-10";
import { useQuery } from "@tanstack/react-query";

import { authClient } from "@/lib/auth-client";
import { useTRPC } from "@/utils/trpc";

export default function Dashboard({
    customerState,
    session,
}: {
    customerState: models.CustomerState | null | undefined;
    session: typeof authClient.$Infer.Session;
}) {
    const trpc = useTRPC();
    const privateData = useQuery(trpc.privateData.queryOptions());

    const hasProSubscription =
        (customerState?.active_subscriptions?.length ?? 0) > 0;

    return (
        <>
            <p>API: {privateData.data?.message}</p>
            <p>Plan: {hasProSubscription ? "Pro" : "Free"}</p>
            {hasProSubscription ? (
                <Button
                    onClick={async () => await authClient.customer.portal()}
                >
                    Manage Subscription
                </Button>
            ) : (
                <Button
                    onClick={async () =>
                        await authClient.checkout({ slug: "pro" })
                    }
                >
                    Upgrade to Pro
                </Button>
            )}
        </>
    );
}
