"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useTRPC } from "@/utils/trpc";

/** How often to look again, and for how long, before saying it is late. */
const POLL_MS = 2_000;
const PATIENCE_MS = 60_000;

/**
 * Whether a checkout's Credits have landed (SM13): asked again every two
 * seconds until they have, then the new balance. If a minute passes
 * without them it says so plainly and keeps looking.
 */
export function PurchaseLanding({ checkoutId }: { checkoutId: string }) {
    const trpc = useTRPC();
    const [openedAt] = useState(() => Date.now());
    const query = useQuery({
        ...trpc.account.purchase.queryOptions({ checkoutId }),
        refetchInterval: (current) =>
            current.state.data?.landed ? false : POLL_MS,
    });
    // Measured to the latest answer, so it changes only when one arrives.
    const waitedTooLong = query.dataUpdatedAt - openedAt >= PATIENCE_MS;

    if (query.data?.landed) {
        return (
            <p className="text-center text-ink-2" aria-live="polite">
                {query.data.credits} Credits added. You now have{" "}
                <strong className="text-ink">
                    {query.data.balance} Credits
                </strong>
                .
            </p>
        );
    }
    if (query.isError) {
        return (
            <p className="type-small text-center text-ink-3">
                Your Credits will show on your account once they arrive.
            </p>
        );
    }
    return (
        <p className="type-small text-center text-ink-3" aria-live="polite">
            {waitedTooLong
                ? "Your Credits have not arrived yet. They usually take under a minute; this page keeps checking, and your account will show them as soon as they land."
                : "Adding your Credits…"}
        </p>
    );
}
