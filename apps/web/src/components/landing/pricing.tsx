import { Button } from "@bramble/ui/components/button";
import { Check } from "lucide-react";
import Link from "next/link";

import {
    offerPrice,
    PACKS,
    PLANS,
    PRICE_LIST,
    SIGNUP_GRANT_CREDITS,
    type Offer,
} from "@/lib/pricing";

import { Section, SectionTitle } from "./section";

/**
 * Pricing in Credits (SM13): sign-up includes enough for one Short Book,
 * then packs or a monthly plan, and what each thing costs. Every figure is
 * read from the price table and the purchase offers (`@/lib/pricing`).
 */

type Card = {
    name: string;
    lead: string;
    lines: string[];
    note: string;
    cta: string;
    highlight: boolean;
};

const offerLine = (offer: Offer) =>
    `${offer.credits} Credits for ${offerPrice(offer)}`;

const CARDS: Card[] = [
    {
        name: "Start free",
        lead: `${SIGNUP_GRANT_CREDITS} Credits`,
        lines: [
            "Enough for one Short Book",
            "Your child as the hero",
            "No card required",
        ],
        note: "Given once, when you sign up. They never expire.",
        cta: "Start free",
        highlight: false,
    },
    {
        name: "Packs",
        lead: `From $${Math.min(...PACKS.map((offer) => offer.dollars))}`,
        lines: PACKS.map(offerLine),
        note: "Bought once. Pack Credits last twelve months.",
        cta: "Get started",
        highlight: true,
    },
    {
        name: "Monthly plans",
        lead: `From $${Math.min(...PLANS.map((offer) => offer.dollars))} a month`,
        lines: PLANS.map(offerLine),
        note: "Each month’s Credits carry over for one more month. Cancel any time.",
        cta: "Get started",
        highlight: false,
    },
];

export function Pricing() {
    return (
        <Section id="pricing">
            <SectionTitle
                label="Simple on purpose"
                line1="Pay in Credits,"
                line2="only for what you make."
            />

            <div className="mx-auto mt-14 grid max-w-5xl gap-4 md:grid-cols-3">
                {CARDS.map((card) => (
                    <article
                        key={card.name}
                        className={`flex flex-col rounded-2xl border bg-paper p-6 md:p-8 ${
                            card.highlight ? "border-ink" : "border-hairline"
                        }`}
                    >
                        <h3 className="type-h3">{card.name}</h3>
                        <p className="type-h1 mt-4">{card.lead}</p>
                        <ul className="mt-6 flex flex-1 flex-col gap-3">
                            {card.lines.map((line) => (
                                <li
                                    key={line}
                                    className="flex items-start gap-2.5 text-[14px] text-ink-2"
                                >
                                    <Check className="mt-0.5 size-4 shrink-0 text-sage" />
                                    {line}
                                </li>
                            ))}
                        </ul>
                        <p className="type-small mt-6 text-ink-3">{card.note}</p>
                        <Button
                            size="lg"
                            variant={card.highlight ? "primary" : "outline"}
                            className="mt-6 w-full"
                            render={<Link href="/register" />}
                        >
                            {card.cta}
                        </Button>
                    </article>
                ))}
            </div>

            <div className="mx-auto mt-8 max-w-5xl rounded-2xl border border-hairline bg-paper p-6 md:p-8">
                <h3 className="type-h3">What things cost</h3>
                <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 md:grid-cols-5">
                    {PRICE_LIST.map((item) => (
                        <div key={item.thing}>
                            <dt className="type-small text-ink-3">
                                {item.thing}
                            </dt>
                            <dd className="text-[15px] text-ink tabular-nums">
                                {item.credits} Credits
                            </dd>
                        </div>
                    ))}
                </dl>
                <p className="type-small mt-4 text-ink-3">
                    The Credits that expire soonest are always spent first,
                    and anything that fails on our side is refunded in full.
                </p>
            </div>
        </Section>
    );
}
