import { defineRelationsPart } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { child } from "./child";

/**
 * The generation audit log (S15): one row per generation, retained for
 * incident review. The `request_id` is the same identifier that travels on
 * the tRPC context, every job event payload and every `ModelCallRecord`
 * (F7), so an incident links this row to its background job and its
 * provider calls.
 *
 * The inputs and outputs hold Child data, so the row cascades away with the
 * Child: the per-Child purge (ADR 0001) must leave nothing behind.
 */

export const generationEvent = pgTable(
    "generation_event",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        /** F7 request identifier: links the job and its provider calls. */
        requestId: text("request_id").notNull(),
        childId: text("child_id")
            .notNull()
            .references(() => child.id, { onDelete: "cascade" }),
        /** What was generated: "story" | "character_sheet" | "edition" | … */
        kind: text("kind").notNull(),
        /**
         * The Skeleton version the generation ran from. A plain id, not an
         * FK: an audit row must never block catalogue maintenance, and a
         * Character Sheet generation has no Skeleton at all.
         */
        skeletonVersionId: text("skeleton_version_id"),
        /** What went in: scenario, profile version, intake answers, … */
        inputs: jsonb("inputs").$type<unknown>().notNull(),
        /** What came out; null when the generation produced nothing. */
        outputs: jsonb("outputs").$type<unknown>(),
        /** "succeeded" | "failed" | "refused". */
        outcome: text("outcome").notNull(),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [
        index("generation_event_childId_idx").on(table.childId),
        index("generation_event_requestId_idx").on(table.requestId),
    ],
);

export const generationRelations = defineRelationsPart(
    { child, generationEvent },
    (r) => ({
        generationEvent: {
            child: r.one.child({
                from: r.generationEvent.childId,
                to: r.child.id,
            }),
        },
    }),
);
