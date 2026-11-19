import { defineRelationsPart } from "drizzle-orm";
import {
    boolean,
    index,
    integer,
    jsonb,
    pgTable,
    text,
    timestamp,
    uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * The Scenario catalogue and its versioned, clinically signed-off Skeletons.
 *
 * A Skeleton version is immutable once live: edits create a new version. The
 * sign-off (reviewed_by/reviewed_at) and the sample-output review are both
 * recorded here so going live is auditable. The Skeleton content itself is
 * jsonb validated by `skeletonSchema` from @cartoon/story at authoring time.
 */

export const scenario = pgTable(
    "scenario",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        slug: text("slug").notNull().unique(),
        category: text("category").notNull(),
        title: text("title").notNull(),
        /** What this Scenario is for, shown in the catalogue. */
        blurb: text("blurb").notNull(),
        /** Age Bands this Scenario suits (validated in the router). */
        ageBands: jsonb("age_bands").$type<string[]>().notNull(),
        sensitive: boolean("sensitive").default(false).notNull(),
        /**
         * Intake questions (S3): 3–6 typed questions, shaped by
         * `intakeQuestionsSchema` from @cartoon/story and validated in the
         * router at authoring time. Null until authored. Answers are given
         * per Story (S4) and validated with `validateIntakeAnswers`.
         */
        intakeQuestions: jsonb("intake_questions").$type<unknown>(),
        /** Set when both Skeleton kinds are live; null = not in catalogue. */
        liveAt: timestamp("live_at"),
        createdAt: timestamp("created_at").defaultNow().notNull(),
        updatedAt: timestamp("updated_at")
            .defaultNow()
            .$onUpdate(() => /* @__PURE__ */ new Date())
            .notNull(),
    },
    (table) => [index("scenario_category_idx").on(table.category)],
);

export const skeletonVersion = pgTable(
    "skeleton_version",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        scenarioId: text("scenario_id")
            .notNull()
            .references(() => scenario.id, { onDelete: "cascade" }),
        /** "full" or "short" (ADR 0004: every Scenario needs both). */
        kind: text("kind").notNull(),
        version: integer("version").notNull(),
        /** The authored Skeleton, shaped by @cartoon/story skeletonSchema. */
        content: jsonb("content").$type<unknown>().notNull(),
        /** "draft" | "live". Live versions are immutable. */
        status: text("status").default("draft").notNull(),
        /** Clinical sign-off: which clinician approved it. */
        reviewedBy: text("reviewed_by"),
        reviewedAt: timestamp("reviewed_at"),
        /** Sample-output review, required before going live. */
        sampleApprovedAt: timestamp("sample_approved_at"),
        sampleNotes: text("sample_notes"),
        createdAt: timestamp("created_at").defaultNow().notNull(),
        updatedAt: timestamp("updated_at")
            .defaultNow()
            .$onUpdate(() => /* @__PURE__ */ new Date())
            .notNull(),
    },
    (table) => [
        index("skeleton_version_scenarioId_idx").on(table.scenarioId),
        uniqueIndex("skeleton_version_scenarioId_kind_version_idx").on(
            table.scenarioId,
            table.kind,
            table.version,
        ),
    ],
);

export const storyRelations = defineRelationsPart(
    { scenario, skeletonVersion },
    (r) => ({
        scenario: {
            skeletonVersions: r.many.skeletonVersion({
                from: r.scenario.id,
                to: r.skeletonVersion.scenarioId,
            }),
        },
        skeletonVersion: {
            scenario: r.one.scenario({
                from: r.skeletonVersion.scenarioId,
                to: r.scenario.id,
            }),
        },
    }),
);
