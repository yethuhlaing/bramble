import { TickMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

/**
 * Two honest cards: try it free, then one payment for the full storybook.
 * Mirrors the actual Polar setup (one-time payment, nothing recurring).
 * The free card carries the solid button: it is the zero-friction door,
 * and the paid card still stands out on its coral border and badge.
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
            "Placeholder feature line",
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
            "Story videos when they arrive",
        ],
        cta: "Unlock everything",
        highlight: true,
    },
] as const;

export function Pricing() {
    return (
        <section
            id="pricing"
            className="mx-auto w-full max-w-5xl scroll-mt-24 px-5 py-12 md:px-8 md:py-16"
        >
            <div className="mx-auto max-w-2xl text-center">
                <p className="eyebrow text-coral">Simple on purpose</p>
                <h2 className="mt-2 text-4xl text-balance md:text-5xl">
                    One price, no subscription
                </h2>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-2">
                {PLANS.map((plan) => (
                    <article
                        key={plan.name}
                        className={`sketch-panel relative flex flex-col p-8 ${
                            plan.highlight ? "border-coral border-2" : ""
                        }`}
                    >
                        {plan.highlight ? (
                            <span className="bg-coral absolute -top-3.5 right-8 rounded-full px-4 py-1 text-xs font-bold text-white">
                                Most loved
                            </span>
                        ) : null}
                        <h3 className="text-xl">{plan.name}</h3>
                        <p className="mt-3">
                            <span className="font-display text-5xl font-bold">
                                {plan.price}
                            </span>
                        </p>
                        <p className="text-muted-foreground mt-1 text-sm">
                            {plan.cadence}
                        </p>
                        <ul className="mt-6 flex-1 space-y-3">
                            {plan.features.map((f) => (
                                <li
                                    key={f}
                                    className="flex items-start gap-2.5 text-sm"
                                >
                                    <TickMark className="text-sage mt-0.5 size-4 shrink-0" />
                                    {f}
                                </li>
                            ))}
                        </ul>
                        <Link
                            href="/register"
                            className={`sketch-btn mt-8 w-full ${
                                plan.highlight ? "bg-card" : "sketch-btn-solid"
                            }`}
                        >
                            {plan.cta}
                        </Link>
                    </article>
                ))}
            </div>
        </section>
    );
}
