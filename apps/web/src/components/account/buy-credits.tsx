"use client";

import { Button } from "@bramble/ui/components/button";
import { useState } from "react";
import { toast } from "sonner";

import { SettingsRow } from "@/components/settings/settings-layout";
import { authClient } from "@/lib/auth-client";
import { offerName, offerPrice, PACKS, PLANS, type Offer } from "@/lib/pricing";

/**
 * The ways to buy Credits (SM13): two packs and two monthly plans, each
 * opening the provider's checkout for its own product, and for a
 * subscriber, the provider's portal to manage or cancel. It owns no
 * entitlement logic: what was bought reaches the ledger by the provider's
 * event, and the page shows it on return.
 */
export default function BuyCredits({ subscriber }: { subscriber: boolean }) {
    const [leaving, setLeaving] = useState<string | null>(null);

    async function leaveFor(target: string, go: () => Promise<unknown>) {
        setLeaving(target);
        try {
            await go();
        } catch {
            setLeaving(null);
            toast.error(
                target === "portal"
                    ? "Could not open your billing page. Try again in a moment."
                    : "Could not open the checkout. Try again in a moment.",
            );
        }
    }

    const offerRow = (offer: Offer) => (
        <SettingsRow
            key={offer.slug}
            label={offerName(offer)}
            description={offerPrice(offer)}
            control={
                <Button
                    size="sm"
                    variant={offer.kind === "plan" ? "outline" : "primary"}
                    disabled={leaving !== null}
                    onClick={() =>
                        leaveFor(offer.slug, () =>
                            authClient.checkout({ slug: offer.slug }),
                        )
                    }
                >
                    {leaving === offer.slug
                        ? "Opening…"
                        : offer.kind === "plan"
                          ? "Subscribe"
                          : "Buy"}
                </Button>
            }
        />
    );

    return (
        <>
            {PACKS.map(offerRow)}
            {PLANS.map(offerRow)}
            <SettingsRow
                label={subscriber ? "Your plan" : "Receipts"}
                description={
                    subscriber
                        ? "Change or cancel your monthly plan, and find your receipts."
                        : "Every receipt for what you have bought."
                }
                control={
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={leaving !== null}
                        onClick={() =>
                            leaveFor("portal", () =>
                                authClient.customer.portal(),
                            )
                        }
                    >
                        {leaving === "portal"
                            ? "Opening…"
                            : subscriber
                              ? "Manage plan"
                              : "Billing & receipts"}
                    </Button>
                }
            />
        </>
    );
}
