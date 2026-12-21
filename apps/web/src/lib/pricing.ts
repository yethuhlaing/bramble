import {
    filmPrice,
    PRICES,
    PURCHASE_OFFERS,
    SIGNUP_GRANT_CREDITS,
    type PurchaseOffer,
} from "@bramble/api/credits/prices";

/**
 * What Bramble sells and what things cost, as the pages show them (SM13).
 * Every figure is read from the price table and the purchase offers in
 * `@bramble/api`; none is typed into a page.
 */

export type Offer = PurchaseOffer & {
    /** The checkout slug: the purchase's own name. */
    slug: keyof typeof PURCHASE_OFFERS;
};

const OFFERS: Offer[] = (
    Object.keys(PURCHASE_OFFERS) as Array<keyof typeof PURCHASE_OFFERS>
).map((slug) => ({ slug, ...PURCHASE_OFFERS[slug] }));

export const PACKS = OFFERS.filter((offer) => offer.kind === "pack");
export const PLANS = OFFERS.filter((offer) => offer.kind === "plan");

export { SIGNUP_GRANT_CREDITS };

/** "$15", or "$15 a month" for a plan. */
export function offerPrice(offer: PurchaseOffer): string {
    return offer.kind === "plan"
        ? `$${offer.dollars} a month`
        : `$${offer.dollars}`;
}

export function offerName(offer: PurchaseOffer): string {
    return offer.kind === "plan"
        ? `${offer.credits} Credits a month`
        : `${offer.credits} Credits`;
}

/** What each thing a Guardian can make costs, in Credits. */
export const PRICE_LIST: Array<{ thing: string; credits: string }> = [
    { thing: "Short Book", credits: `${PRICES.short_book}` },
    { thing: "Full Book", credits: `${PRICES.full_book}` },
    {
        thing: "Read-Along",
        credits: `${PRICES.short_read_along} or ${PRICES.full_read_along}`,
    },
    { thing: "Short Film", credits: `${filmPrice("short").total}` },
    { thing: "Full Film", credits: `${filmPrice("full").total}` },
];

/** How purchased Credits last, in the Guardian's words. */
export const EXPIRY_RULES = [
    "Pack Credits last twelve months.",
    "A month’s plan Credits carry over for one more month.",
    "The Credits that expire soonest are always spent first.",
] as const;
