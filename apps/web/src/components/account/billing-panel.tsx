"use client";

import type { Tier } from "@bramble/api/tier";
import { useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

/**
 * The billing surface. It owns no entitlement logic: the `tier` comes from
 * S12's own reader on the server, and the two buttons are the Polar plugin's
 * own endpoints (`/checkout`, `/customer/portal`), both of which navigate away
 * to Polar and come back through POLAR_SUCCESS_URL. Because the tier is read
 * server-side on every render, an unlock completed in the sandbox shows up here
 * the moment the Guardian lands back on this page.
 */
export default function BillingPanel({ tier }: { tier: Tier }) {
    const [busy, setBusy] = useState(false);

    async function leaveFor(
        what: "checkout" | "portal",
        go: () => Promise<unknown>,
    ) {
        setBusy(true);
        try {
            await go();
        } catch {
            setBusy(false);
            toast.error(
                what === "checkout"
                    ? "Could not open the checkout. Try again in a moment."
                    : "Could not open your billing page. Try again in a moment.",
            );
        }
    }

    if (tier === "paid") {
        return (
            <div className="space-y-4">
                <p className="text-base">
                    <span className="font-display text-lg">
                        You have the full storybook.
                    </span>{" "}
                    One payment, already made. Full-length books, every
                    scenario, no watermark, and a generous allowance for redoing
                    a page you don&rsquo;t like.
                </p>
                <p className="text-muted-foreground">
                    There is no subscription to cancel — nothing will be charged
                    again. Your receipt and payment details live with Polar, our
                    payment provider.
                </p>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                        leaveFor("portal", () => authClient.customer.portal())
                    }
                    className="sketch-btn bg-card disabled:pointer-events-none disabled:opacity-50"
                >
                    {busy ? "Opening…" : "View receipt and payment details"}
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <p className="text-base">
                <span className="font-display text-lg">
                    You&rsquo;re on the free storybook.
                </span>{" "}
                You can make short books — six pages, fully illustrated, yours
                to keep and reread. They carry a small &ldquo;free
                preview&rdquo; mark.
            </p>
            <p className="text-muted-foreground">
                Unlocking is a single payment, not a subscription. It opens
                full-length books, every scenario, books without the mark, and a
                much larger allowance for redoing a page.
            </p>
            <button
                type="button"
                disabled={busy}
                onClick={() =>
                    leaveFor("checkout", () =>
                        authClient.checkout({ slug: "pro" }),
                    )
                }
                className="sketch-btn sketch-btn-solid disabled:pointer-events-none disabled:opacity-50"
            >
                {busy ? "Opening…" : "Unlock the full storybook"}
            </button>
        </div>
    );
}
