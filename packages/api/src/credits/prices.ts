import type { Purchase } from "@bramble/auth";

/**
 * The price table (SM9): what everything costs, in Credits, in one place.
 *
 * Every charge reads its price from here and from nowhere else, so a price
 * moves without a code change anywhere but this table. Every figure sits
 * well above what the thing costs to make (see the spec's cost basis).
 *
 * A Film is paid in two parts: a small part when its Storyboard is drawn,
 * the rest when the Guardian presses Animate, so walking away from a
 * Storyboard costs little. Its whole price is the sum of the two.
 *
 * Pure: no IO.
 */

export const PRICES = {
    short_book: 20,
    full_book: 40,
    short_read_along: 15,
    full_read_along: 25,
    short_film_storyboard: 20,
    short_film_animate: 80,
    full_film_storyboard: 20,
    full_film_animate: 160,
    /** One Shot re-animated beyond the ones a Film includes. */
    clip_redo: 5,
} as const satisfies Record<string, number>;

export type Product = keyof typeof PRICES;

/**
 * What every new Account Holder is given, once, and never loses: enough
 * for one Short Book (ADR 0004).
 */
export const SIGNUP_GRANT_CREDITS = PRICES.short_book;

/** What a Guardian reads in their history for each product. */
export const PRODUCT_LABELS: Record<Product, string> = {
    short_book: "Short Book",
    full_book: "Full Book",
    short_read_along: "Read-Along of a Short Book",
    full_read_along: "Read-Along of a Full Book",
    short_film_storyboard: "Short Film, Storyboard",
    short_film_animate: "Short Film, Animate",
    full_film_storyboard: "Full Film, Storyboard",
    full_film_animate: "Full Film, Animate",
    clip_redo: "Shot redo",
};

type Kind = "short" | "full";

export function priceOf(product: Product): number {
    return PRICES[product];
}

/** The product a Book of this kind is charged as. */
export function bookProduct(kind: Kind): Product {
    return kind === "full" ? "full_book" : "short_book";
}

/** The product a Read-Along of a Book of this kind is charged as. */
export function readAlongProduct(kind: Kind): Product {
    return kind === "full" ? "full_read_along" : "short_read_along";
}

/** A Film's two charges and what they come to together. */
export function filmPrice(kind: Kind): {
    storyboard: Product;
    animate: Product;
    total: number;
} {
    const storyboard: Product =
        kind === "full" ? "full_film_storyboard" : "short_film_storyboard";
    const animate: Product =
        kind === "full" ? "full_film_animate" : "short_film_animate";
    return {
        storyboard,
        animate,
        total: PRICES[storyboard] + PRICES[animate],
    };
}

/**
 * What Bramble sells (SM11), beside what things cost: each purchase, the
 * Credits it grants and what the Guardian pays for it. The provider holds
 * only the product; which provider product each is lives in configuration.
 *
 * A pack is bought once and its Credits last twelve months. A plan is
 * billed monthly and each month's Credits carry over one month.
 */
export type PurchaseOffer = {
    kind: "pack" | "plan";
    credits: number;
    /** What the Guardian pays, in whole US dollars; a plan's is per month. */
    dollars: number;
};

export const PURCHASE_OFFERS = {
    pack_100: { kind: "pack", credits: 100, dollars: 15 },
    pack_300: { kind: "pack", credits: 300, dollars: 39 },
    plan_150: { kind: "plan", credits: 150, dollars: 15 },
    plan_320: { kind: "plan", credits: 320, dollars: 29 },
} as const satisfies Record<Purchase, PurchaseOffer>;

/** What a Guardian reads in their history for each purchase. */
export function purchaseLabel(purchase: Purchase): string {
    const offer = PURCHASE_OFFERS[purchase];
    return offer.kind === "pack"
        ? `Pack of ${offer.credits} Credits`
        : `Monthly plan, ${offer.credits} Credits`;
}
