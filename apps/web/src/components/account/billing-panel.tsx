"use client";

import type { Tier } from "@bramble/api/tier";
import { Button } from "@bramble/ui/components/button";
import { Dot, Tag } from "@bramble/ui/components/tag";
import { useState } from "react";
import { toast } from "sonner";

import { SettingsRow } from "@/components/settings/settings-layout";
import { authClient } from "@/lib/auth-client";

/**
 * The plan row of the account screen. It owns no entitlement logic: the `tier` comes from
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
            <SettingsRow
                label={
                    <span className="flex items-center gap-2">
                        Full storybook
                        <Tag>
                            <Dot tone="sage" />
                            Active
                        </Tag>
                    </span>
                }
                description="One-time payment. No subscription, nothing more to pay."
                control={
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                            leaveFor("portal", () =>
                                authClient.customer.portal(),
                            )
                        }
                    >
                        {busy ? "Opening…" : "Billing & receipts"}
                    </Button>
                }
            />
        );
    }

    return (
        <SettingsRow
            label={
                <span className="flex items-center gap-2">
                    Free
                    <Tag>
                        <Dot tone="ink" />
                        Current plan
                    </Tag>
                </span>
            }
            description="Six-page books with a small preview mark. Upgrade once for full-length books, every scenario and no mark."
            control={
                <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                        leaveFor("checkout", () =>
                            authClient.checkout({ slug: "pro" }),
                        )
                    }
                >
                    {busy ? "Opening…" : "Upgrade"}
                </Button>
            }
        />
    );
}
