import { defineRelationsPart, sql } from "drizzle-orm";
import {
    index,
    jsonb,
    pgTable,
    text,
    timestamp,
    uniqueIndex,
    type AnyPgColumn,
} from "drizzle-orm/pg-core";

import { user } from "./auth";

/**
 * ADR 0001: the Child is the root. A Child has NO owner column; access is a
 * Guardianship lookup, so a change of family never destroys a Child's series.
 *
 * ADR 0002: a Profile is edited by writing a new immutable Profile Version.
 * The Child points at the current one; a Story stays pinned to the version it
 * was generated from.
 *
 * ADR 0005: likeness comes from declared traits only. Nothing here stores or
 * references an uploaded image.
 */

/** Declared traits the Hero is drawn from. Never a photograph (ADR 0005). */
export type ChildAppearance = {
    skinTone: string;
    hairColour: string;
    hairTexture: string;
    hairLength: string;
    eyeColour: string;
    glasses: boolean;
    freckles: boolean;
    wheelchair: boolean;
    hearingAid: boolean;
    prosthetic: boolean;
    birthmark: boolean;
    feedingTube: boolean;
};

/** Everything is optional: a sparse world is a valid world. */
export type ChildWorldDetails = {
    siblings?: { name: string; age: number }[];
    pets?: { name: string; species: string }[];
    comfortObject?: string;
    bestFriend?: string;
    favouriteColour?: string;
    favouriteAnimal?: string;
    favouriteFood?: string;
};

/**
 * One family word (E18.1): what a Story would say → what this family says.
 * Shaped and bounded by `lexiconSchema` in @bramble/story; moderated on
 * entry and on every edit in the router (18.8), never here.
 */
export type ChildLexiconTerm = {
    canonical: string;
    family: string;
};

/** Stored here; enforced at generation time (S14). */
export type ChildSensitivities = {
    topicsToAvoid: string[];
    wordsToAvoid: string[];
    knownTriggers: string[];
};

export const child = pgTable("child", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    // Nullable only during the creation batch; set before the batch commits.
    currentProfileVersionId: text("current_profile_version_id").references(
        (): AnyPgColumn => profileVersion.id,
    ),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
        .defaultNow()
        .$onUpdate(() => new Date())
        .notNull(),
});

export const guardianship = pgTable(
    "guardianship",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        childId: text("child_id")
            .notNull()
            .references(() => child.id, { onDelete: "cascade" }),
        guardianId: text("guardian_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        createdAt: timestamp("created_at").defaultNow().notNull(),
        updatedAt: timestamp("updated_at")
            .defaultNow()
            .$onUpdate(() => new Date())
            .notNull(),
    },
    (table) => [
        uniqueIndex("guardianship_childId_guardianId_idx").on(
            table.childId,
            table.guardianId,
        ),
        index("guardianship_guardianId_idx").on(table.guardianId),
    ],
);

export const profileVersion = pgTable(
    "profile_version",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        childId: text("child_id")
            .notNull()
            .references(() => child.id, { onDelete: "cascade" }),
        name: text("name").notNull(),
        namePronunciation: text("name_pronunciation"),
        // ADR 0003: independent axes. Neither derives from the other.
        ageBand: text("age_band").notNull(),
        readingLevel: text("reading_level").notNull(),
        pronouns: text("pronouns").notNull(),
        appearance: jsonb("appearance").$type<ChildAppearance>().notNull(),
        worldDetails: jsonb("world_details")
            .$type<ChildWorldDetails>()
            .notNull(),
        familyStructure: text("family_structure").notNull(),
        sensitivities: jsonb("sensitivities")
            .$type<ChildSensitivities>()
            .notNull(),
        /**
         * The Lexicon (E18.1): declared by a Guardian, so versioned with the
         * rest of the Profile (ADR 0007). Defaults to empty so every Profile
         * Version written before it existed stays a complete Profile.
         */
        lexicon: jsonb("lexicon")
            .$type<ChildLexiconTerm[]>()
            .default(sql`'[]'::jsonb`)
            .notNull(),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [index("profile_version_childId_idx").on(table.childId)],
);

export const childRelations = defineRelationsPart(
    { child, guardianship, profileVersion, user },
    (r) => ({
        child: {
            guardianships: r.many.guardianship({
                from: r.child.id,
                to: r.guardianship.childId,
            }),
            profileVersions: r.many.profileVersion({
                from: r.child.id,
                to: r.profileVersion.childId,
            }),
            currentProfileVersion: r.one.profileVersion({
                from: r.child.currentProfileVersionId,
                to: r.profileVersion.id,
            }),
        },
        guardianship: {
            child: r.one.child({
                from: r.guardianship.childId,
                to: r.child.id,
            }),
            guardian: r.one.user({
                from: r.guardianship.guardianId,
                to: r.user.id,
            }),
        },
        profileVersion: {
            child: r.one.child({
                from: r.profileVersion.childId,
                to: r.child.id,
            }),
        },
    }),
);
