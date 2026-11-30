import { sql } from "drizzle-orm";
import { boolean, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { user } from "./auth";

/**
 * The Guardian's standing choices, as opposed to a Child's Profile.
 *
 * The distinction is the whole point of this table, and it is narrow on
 * purpose. A Child's Age Band, Reading Level, appearance and sensitivities
 * live on `profile_version`, are versioned, and are the truth about that
 * Child (ADR 0003, ADR 0007). Nothing here may override any of it — ADR 0011.
 *
 * What is left is genuinely household-level: two avoid lists that describe
 * the family rather than any one child ("we don't do hospitals", "we don't
 * say 'naughty' in this house"). Generation **unions** them with that
 * Child's own lists. They can only ever lengthen an avoid list, never
 * shorten one, which is what makes them safe to apply to a Story generated
 * from a Profile Version written before they existed.
 *
 * Deliberately absent: default Age Band and default Reading Level. Both are
 * facts about one child, not habits of a household, and the profile builder
 * already refuses to guess them for exactly that reason. ADR 0011 records
 * the argument.
 *
 * The notify flag is a delivery preference, and `unsubscribeToken` is what
 * makes the one-click unsubscribe link in an email work without a session. It
 * is a capability: knowing it is enough to turn the emails off, which is the
 * point, and it buys nothing else.
 *
 * The row is optional. A Guardian who has never opened Settings has no row,
 * and every reader falls back to the defaults rather than demanding one
 * exists.
 */
export const userPreferences = pgTable("user_preferences", {
    userId: text("user_id")
        .primaryKey()
        .references(() => user.id, { onDelete: "cascade" }),

    /** Unioned with each Child's own `topicsToAvoid`. Never subtracts. */
    alwaysAvoidTopics: jsonb("always_avoid_topics")
        .$type<string[]>()
        .default(sql`'[]'::jsonb`)
        .notNull(),

    /** Unioned with each Child's own `wordsToAvoid`. Never subtracts. */
    alwaysAvoidWords: jsonb("always_avoid_words")
        .$type<string[]>()
        .default(sql`'[]'::jsonb`)
        .notNull(),

    /**
     * "Your story is ready" — the only email this product sends, and the
     * only one it has a trigger for. A digest or a nudge would need a
     * schedule behind it; there is no column here for an email nothing
     * sends, because the screen that offers the toggle would be lying.
     */
    notifyStoryReady: boolean("notify_story_ready").default(true).notNull(),

    /**
     * Bearer capability for the unsubscribe link. Rotated whenever the
     * Guardian turns an email back on, so a link from an old message stops
     * working.
     */
    unsubscribeToken: text("unsubscribe_token")
        .notNull()
        .unique()
        .$defaultFn(() => crypto.randomUUID()),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
        .defaultNow()
        .$onUpdate(() => new Date())
        .notNull(),
});
