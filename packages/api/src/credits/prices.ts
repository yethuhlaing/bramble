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
