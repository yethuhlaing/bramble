import { Button } from "@bramble/ui/components/button";
import { Check } from "lucide-react";
import Link from "next/link";

import { Section, SectionTitle } from "./section";

/**
 * Two honest cards: try it free, then one payment for the full storybook.
 * Mirrors the actual Polar setup (one-time payment, nothing recurring).
 * Prices and feature lists are placeholders.
 */
const PLANS = [
    {
        name: "First story",
        price: "Free",
        cadence: "no card required",
        features: [
            "One full illustrated story",
            "Your child as the hero",
            "Read it in the library",
            "Watch it as a short film",
        ],
        cta: "Start free",
        highlight: false,
    },
    {
        name: "Full storybook",
        price: "$19",
        cadence: "one payment, nothing recurring (placeholder)",
        features: [
            "Unlimited stories for your child",
            "Download every book as a PDF",
            "Print-ready pages",
            "Every story as a narrated film",
        ],
        cta: "Unlock everything",
        highlight: true,
    },
] as const;

export function Pricing() {
    return (
        <Section id="pricing">
            <SectionTitle
                label="Simple on purpose"
                line1="One price,"
                line2="no subscription."
            />

            <div className="mx-auto mt-14 grid max-w-4xl gap-4 md:grid-cols-2">
                {PLANS.map((plan) => (
                    <article
                        key={plan.name}
                        className={`flex flex-col rounded-2xl border bg-paper p-6 md:p-8 ${
                            plan.highlight ? "border-ink" : "border-hairline"
                        }`}
                    >
                        <h3 className="type-h3">{plan.name}</h3>
                        <p className="type-h1 mt-4">{plan.price}</p>
                        <p className="type-small mt-1 text-ink-3">
                            {plan.cadence}
                        </p>
                        <ul className="mt-6 flex flex-1 flex-col gap-3">
                            {plan.features.map((feature) => (
                                <li
                                    key={feature}
                                    className="flex items-start gap-2.5 text-[14px] text-ink-2"
                                >
                                    <Check className="mt-0.5 size-4 shrink-0 text-sage" />
                                    {feature}
                                </li>
                            ))}
                        </ul>
                        <Button
                            size="lg"
                            variant={plan.highlight ? "primary" : "outline"}
                            className="mt-8 w-full"
                            render={<Link href="/register" />}
                        >
                            {plan.cta}
                        </Button>
                    </article>
                ))}
            </div>
        </Section>
    );
}
