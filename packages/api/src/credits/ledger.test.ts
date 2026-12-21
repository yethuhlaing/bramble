import { describe, expect, it } from "vitest";

import {
    balanceOf,
    historyOf,
    planRefund,
    planSpend,
    REFUND_LOT_DAYS,
    soonestExpiry,
    type LedgerRow,
} from "./ledger";
import { filmPrice, PRICES, priceOf } from "./prices";

/**
 * The ledger's arithmetic and the price table (SM9), tested directly: pure
 * functions of the rows, with no database and no clock but the one given.
 */

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2027-03-01T12:00:00Z");
const days = (n: number) => new Date(NOW.getTime() + n * DAY);

let sequence = 0;
function grant(id: string, credits: number, expiresAt: Date | null): LedgerRow {
    sequence += 1;
    return {
        id,
        sequence,
        kind: "grant",
        credits,
        lotCredits: credits,
        expiresAt,
        draws: [],
        refundOf: null,
        reason: "pack",
        subjectId: null,
        createdAt: days(-40),
    };
}

/** Applies a planned spend as the ledger would record it. */
function spent(rows: LedgerRow[], id: string, credits: number, at = NOW) {
    const plan = planSpend(rows, credits, at);
    if (!plan.ok) throw new Error("expected the spend to be covered");
    sequence += 1;
    return [
        ...rows,
        {
            id,
            sequence,
            kind: "spend" as const,
            credits,
            lotCredits: 0,
            expiresAt: null,
            draws: plan.draws,
            refundOf: null,
            reason: "short_book",
            subjectId: "story-1",
            createdAt: at,
        },
    ];
}

describe("ledger arithmetic", () => {
    it("draws a spend from the soonest-expiring lot first, a lot that never expires last, and records the lots", () => {
        const rows = [
            grant("forever", 20, null),
            grant("late", 30, days(60)),
            grant("soon", 10, days(5)),
        ];
        const plan = planSpend(rows, 25, NOW);
        expect(plan).toEqual({
            ok: true,
            draws: [
                { lotId: "soon", credits: 10 },
                { lotId: "late", credits: 15 },
            ],
        });
        const after = spent(rows, "s1", 25);
        expect(balanceOf(after, NOW)).toBe(35);
        expect(soonestExpiry(after, NOW)).toEqual(days(60));
    });

    it("does not count an expired lot toward the balance, or spend from it", () => {
        const rows = [grant("gone", 50, days(-1)), grant("kept", 20, null)];
        expect(balanceOf(rows, NOW)).toBe(20);
        expect(soonestExpiry(rows, NOW)).toBeNull();
        expect(planSpend(rows, 20, NOW)).toEqual({
            ok: true,
            draws: [{ lotId: "kept", credits: 20 }],
        });
    });

    it("refuses a spend larger than the balance, drawing nothing, and never goes below zero", () => {
        const rows = [grant("only", 20, null)];
        expect(planSpend(rows, 40, NOW)).toEqual({
            ok: false,
            price: 40,
            balance: 20,
            shortBy: 20,
        });
        const empty = spent(rows, "s1", 20);
        expect(balanceOf(empty, NOW)).toBe(0);
        expect(planSpend(empty, 1, NOW)).toMatchObject({
            ok: false,
            shortBy: 1,
        });
    });

    it("refunds a spend in full to the lots it came from", () => {
        const rows = spent(
            [grant("soon", 10, days(5)), grant("late", 30, days(60))],
            "s1",
            25,
        );
        const plan = planRefund(rows, "s1", NOW);
        expect(plan).toEqual({
            credits: 25,
            draws: [
                { lotId: "soon", credits: 10 },
                { lotId: "late", credits: 15 },
            ],
            lotCredits: 0,
            expiresAt: null,
        });
        const refunded = [
            ...rows,
            {
                ...rows[0]!,
                id: "r1",
                sequence: 99,
                kind: "refund" as const,
                credits: 25,
                lotCredits: 0,
                expiresAt: null,
                draws: plan!.draws,
                refundOf: "s1",
            },
        ];
        expect(balanceOf(refunded, NOW)).toBe(40);
        // Given back once only.
        expect(planRefund(refunded, "s1", NOW)).toBeNull();
    });

    it("gives Credits from a lot that has since expired thirty days of their own", () => {
        const rows = spent(
            [grant("soon", 10, days(5)), grant("late", 30, days(60))],
            "s1",
            25,
        );
        const later = days(10);
        const plan = planRefund(rows, "s1", later);
        expect(plan).toEqual({
            credits: 25,
            draws: [{ lotId: "late", credits: 15 }],
            lotCredits: 10,
            expiresAt: new Date(later.getTime() + REFUND_LOT_DAYS * DAY),
        });
    });

    it("tells what was granted, spent and refunded, and shows a lot that ran out its time as expired", () => {
        const rows = spent(
            [grant("old", 10, days(-2)), grant("kept", 20, null)],
            "s1",
            5,
            days(-10),
        );
        const history = historyOf(rows, NOW);
        expect(history.map((entry) => [entry.kind, entry.credits])).toEqual([
            ["expired", 5],
            ["spent", 5],
            ["granted", 20],
            ["granted", 10],
        ]);
    });
});

describe("the price table", () => {
    it("holds every figure, the Film in two parts", () => {
        expect(PRICES).toEqual({
            short_book: 20,
            full_book: 40,
            short_read_along: 15,
            full_read_along: 25,
            short_film_storyboard: 20,
            short_film_animate: 80,
            full_film_storyboard: 20,
            full_film_animate: 160,
            clip_redo: 5,
        });
        expect(filmPrice("short")).toEqual({
            storyboard: "short_film_storyboard",
            animate: "short_film_animate",
            total: 100,
        });
        expect(filmPrice("full").total).toBe(180);
        expect(priceOf("clip_redo")).toBe(5);
    });
});
