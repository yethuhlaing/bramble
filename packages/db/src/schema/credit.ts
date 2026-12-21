import {
    integer,
    jsonb,
    pgTable,
    text,
    timestamp,
    uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

/**
 * The Credit ledger (SM9): the truth about what an Account Holder can make.
 *
 * The payment provider sells; this decides. A charge commits in the same
 * transaction as the Story state change it pays for, and a refund in the
 * same transaction as the failure, which a provider read on every request
 * could never do.
 *
 * Append-only: one row per grant, spend, refund or expiry, never updated.
 * A grant is a **lot** with an expiry (or none); a spend draws from the
 * lots that expire soonest and records which; a refund returns Credits to
 * the lots they came from, and becomes a lot itself for those whose lot
 * has since expired. The balance is what remains in unexpired lots, worked
 * out from the rows (`@bramble/api`'s ledger core), never stored.
 */

export const CREDIT_ENTRY_KINDS = [
    "grant",
    "spend",
    "refund",
    "expiry",
] as const;
export type CreditEntryKind = (typeof CREDIT_ENTRY_KINDS)[number];

/** Credits moved against one lot: drawn from it, or returned to it. */
export type CreditDraw = { lotId: string; credits: number };

export const creditLedger = pgTable(
    "credit_ledger",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        /** Deleting the account removes its ledger with it. */
        accountHolderId: text("account_holder_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        /**
         * The row's place in this Account Holder's ledger: 1, 2, 3… Unique
         * per Account Holder, so two writes made from the same reading of
         * the ledger cannot both land — the second is refused and reads
         * again. That is what keeps two concurrent spends from both
         * drawing on the same Credits.
         */
        sequence: integer("sequence").notNull(),
        kind: text("kind").$type<CreditEntryKind>().notNull(),
        /**
         * Credits moved; the kind says which way. Positive, but for an
         * expiry closing a lot already spent to nothing, which moves none.
         */
        credits: integer("credits").notNull(),
        /**
         * Credits this row holds as a lot of its own: all of a grant's;
         * the part of a refund whose lots had expired; none otherwise.
         */
        lotCredits: integer("lot_credits").notNull().default(0),
        /** When this row's lot stops counting. Null: never. */
        expiresAt: timestamp("expires_at"),
        /**
         * The lots a spend drew from, a refund returned to, or an expiry
         * took what was left of.
         */
        draws: jsonb("draws").$type<CreditDraw[]>().notNull().default([]),
        /** The spend a refund gives back. */
        refundOf: text("refund_of"),
        /** What it was for: a product from the price table, or a grant's source. */
        reason: text("reason").notNull(),
        /**
         * What a spend paid for, when it paid for something: a Story's id.
         * Not a reference — the ledger outlives what it names.
         */
        subjectId: text("subject_id"),
        /** A repeated event or a re-run job step writes nothing twice. */
        idempotencyKey: text("idempotency_key").notNull().unique(),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [
        uniqueIndex("credit_ledger_holder_sequence_idx").on(
            table.accountHolderId,
            table.sequence,
        ),
    ],
);

/**
 * A payment event that verified as the provider's but granted nothing
 * (SM11): its product is not one Bramble sells, its Account Holder is not
 * one Bramble knows, or it refunds an order that granted nothing. Kept so
 * a purchase that went astray can be found and put right by hand.
 *
 * No reference to `user`: an unknown Account Holder is the point.
 */
export const REJECTED_PAYMENT_REASONS = [
    "unknown_product",
    "unknown_account_holder",
    "unknown_order",
] as const;
export type RejectedPaymentReason = (typeof REJECTED_PAYMENT_REASONS)[number];

export const rejectedPaymentEvent = pgTable(
    "rejected_payment_event",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        /** Which event it was: `order_paid` or `order_refunded`. */
        eventType: text("event_type").notNull(),
        orderId: text("order_id").notNull(),
        reason: text("reason").$type<RejectedPaymentReason>().notNull(),
        accountHolderId: text("account_holder_id"),
        productId: text("product_id"),
        receivedAt: timestamp("received_at").defaultNow().notNull(),
    },
    // A repeat delivery of the same event is recorded once.
    (table) => [
        uniqueIndex("rejected_payment_event_order_type_idx").on(
            table.orderId,
            table.eventType,
        ),
    ],
);
