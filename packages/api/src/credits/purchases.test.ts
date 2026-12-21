import { describe, expect, it } from "vitest";

import {
    balanceOf,
    historyOf,
    planClose,
    planRefund,
    planSpend,
    type LedgerRow,
} from "./ledger";
import { PURCHASE_OFFERS } from "./prices";
import { addMonths, purchaseExpiry } from "./purchases";

/**
 * Purchased Credits (SM11), tested directly: when a pack's and a plan's
 * Credits expire, and how a refunded purchase's lot is closed. Pure: no
 * database and no clock but the one given.
 */

const at = (iso: string) => new Date(iso);

function lot(
    id: string,
    credits: number,
    expiresAt: Date | null,
    sequence: number,
): LedgerRow {
    return {
        id,
        sequence,
        kind: "grant",
        credits,
        lotCredits: credits,
        expiresAt,
        draws: [],
        refundOf: null,
        reason: "plan_150",
        subjectId: null,
        createdAt: at("2027-01-01T00:00:00Z"),
    };
}

function spendOf(
    rows: LedgerRow[],
    id: string,
    credits: number,
    now: Date,
): LedgerRow[] {
    const plan = planSpend(rows, credits, now);
    if (!plan.ok) throw new Error("expected the spend to be covered");
    return [
        ...rows,
        {
            id,
            sequence: rows.length + 1,
            kind: "spend",
            credits,
            lotCredits: 0,
            expiresAt: null,
            draws: plan.draws,
            refundOf: null,
            reason: "short_book",
            subjectId: `story-${id}`,
            createdAt: now,
        },
    ];
}

function closed(rows: LedgerRow[], lotId: string): LedgerRow[] {
    const plan = planClose(rows, lotId);
    if (!plan) throw new Error("expected the lot to close");
    return [
        ...rows,
        {
            id: `close-${lotId}`,
            sequence: rows.length + 1,
            kind: "expiry",
            credits: plan.credits,
            lotCredits: 0,
            expiresAt: null,
            draws: plan.draws,
            refundOf: null,
            reason: "purchase_refund",
            subjectId: null,
            createdAt: at("2027-01-10T00:00:00Z"),
        },
    ];
}

describe("purchase expiry (SM11)", () => {
    it("sells two packs and two plans at the prices and Credits in the table", () => {
        expect(PURCHASE_OFFERS).toEqual({
            pack_100: { kind: "pack", credits: 100, dollars: 15 },
            pack_300: { kind: "pack", credits: 300, dollars: 39 },
            plan_150: { kind: "plan", credits: 150, dollars: 15 },
            plan_320: { kind: "plan", credits: 320, dollars: 29 },
        });
    });

    it("a pack lasts twelve months from the day it was paid for", () => {
        expect(
            purchaseExpiry("pack_100", {
                paidAt: at("2027-03-15T10:00:00Z"),
                period: null,
            }),
        ).toEqual(at("2028-03-15T10:00:00Z"));
    });

    it("moves by calendar months, clamped to a shorter month's last day", () => {
        expect(addMonths(at("2027-01-31T00:00:00Z"), 1)).toEqual(
            at("2027-02-28T00:00:00Z"),
        );
        expect(addMonths(at("2028-01-31T00:00:00Z"), 1)).toEqual(
            at("2028-02-29T00:00:00Z"),
        );
        expect(addMonths(at("2027-11-30T00:00:00Z"), 3)).toEqual(
            at("2028-02-29T00:00:00Z"),
        );
    });

    it("rollover: a plan lot is spendable through the following period and not after", () => {
        const period = {
            start: at("2027-01-01T00:00:00Z"),
            end: at("2027-02-01T00:00:00Z"),
        };
        const expiresAt = purchaseExpiry("plan_150", {
            paidAt: period.start,
            period,
        });
        expect(expiresAt).toEqual(at("2027-03-01T00:00:00Z"));

        const rows = [lot("january", 150, expiresAt, 1)];
        // In its own period, and all through the next one.
        expect(balanceOf(rows, at("2027-01-20T00:00:00Z"))).toBe(150);
        expect(balanceOf(rows, at("2027-02-28T23:59:59Z"))).toBe(150);
        // Not after.
        expect(balanceOf(rows, at("2027-03-01T00:00:00Z"))).toBe(0);
    });

    it("next month's Credits arrive while last month's remainder still counts, and the remainder is spent first", () => {
        const january = lot("january", 150, at("2027-03-01T00:00:00Z"), 1);
        const february = lot("february", 150, at("2027-04-01T00:00:00Z"), 2);
        const spentIn = spendOf([january], "a", 100, at("2027-01-20T00:00:00Z"));
        const rows = [...spentIn, february];

        const now = at("2027-02-10T00:00:00Z");
        expect(balanceOf(rows, now)).toBe(200);
        const plan = planSpend(rows, 60, now);
        expect(plan).toEqual({
            ok: true,
            draws: [
                { lotId: "january", credits: 50 },
                { lotId: "february", credits: 10 },
            ],
        });
    });
});

describe("closing a refunded purchase's lot (SM11)", () => {
    it("takes what is left of the lot and nothing spent from it", () => {
        const now = at("2027-01-05T00:00:00Z");
        const rows = spendOf(
            [lot("pack", 100, null, 1), lot("other", 20, null, 2)],
            "a",
            30,
            now,
        );
        // Both never expire; the older lot is drawn first.
        expect(planClose(rows, "pack")).toEqual({
            credits: 70,
            draws: [{ lotId: "pack", credits: 70 }],
        });
        expect(balanceOf(closed(rows, "pack"), now)).toBe(20);
    });

    it("closes a lot spent to nothing without moving a Credit, and once only", () => {
        const now = at("2027-01-05T00:00:00Z");
        const rows = closed(spendOf([lot("pack", 100, null, 1)], "a", 100, now), "pack");
        expect(balanceOf(rows, now)).toBe(0);
        expect(planClose(rows, "pack")).toBeNull();
        // Nothing moved, so the history shows no expiry.
        expect(
            historyOf(rows, now).filter((entry) => entry.kind === "expired"),
        ).toEqual([]);
    });

    it("a charge refunded later goes back to the closed lot, where it no longer counts", () => {
        const now = at("2027-01-05T00:00:00Z");
        const rows = closed(spendOf([lot("pack", 100, null, 1)], "a", 30, now), "pack");

        const refund = planRefund(rows, "a", now);
        expect(refund).toMatchObject({
            credits: 30,
            draws: [{ lotId: "pack", credits: 30 }],
            lotCredits: 0,
        });
        const refunded: LedgerRow[] = [
            ...rows,
            {
                id: "refund-a",
                sequence: rows.length + 1,
                kind: "refund",
                credits: refund!.credits,
                lotCredits: refund!.lotCredits,
                expiresAt: refund!.expiresAt,
                draws: refund!.draws,
                refundOf: "a",
                reason: "short_book",
                subjectId: "story-a",
                createdAt: now,
            },
        ];
        expect(balanceOf(refunded, now)).toBe(0);
    });
});
