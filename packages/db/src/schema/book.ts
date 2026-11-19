import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { child } from "./child";
import { story, type StoryParentLetter } from "./story";

/**
 * A Book is a finalised, immutable Story (ADR 0002). Finalise copies
 * everything a reader needs into `content` in one write; nothing afterwards
 * — a Page regeneration, a Profile edit, a new Skeleton version — can reach
 * it, because nothing ever updates a `book` row. S11 renders an Edition from
 * `content` alone (art is read by its frozen storage keys).
 */
export type BookContent = {
    title: string | null;
    dedication: string | null;
    parentLetter: StoryParentLetter | null;
    /** Pages in reading order, with the frozen art keys (private bucket). */
    pages: Array<{ pageNumber: number; text: string; artKey: string | null }>;
    coverKey: string | null;
    /** The pinned bindings, frozen permanently (ADR 0002). */
    skeletonVersionId: string;
    profileVersionId: string;
};

export const book = pgTable("book", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    /** The Child is the root (ADR 0001): deletion cascades from `child`. */
    childId: text("child_id")
        .notNull()
        .references(() => child.id, { onDelete: "cascade" }),
    /** One Book per Story: Finalise happens at most once. */
    storyId: text("story_id")
        .notNull()
        .unique()
        .references(() => story.id, { onDelete: "cascade" }),
    content: jsonb("content").$type<BookContent>().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});
