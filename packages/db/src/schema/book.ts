import { boolean, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { child } from "./child";
import { story, type StoryParentLetter, type TextPlacement } from "./story";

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
    /**
     * Pages in reading order, with the frozen art keys (private bucket).
     * `textPlacement` is absent on a Book made before it was a choice,
     * which was always the bottom.
     */
    pages: Array<{
        pageNumber: number;
        text: string;
        artKey: string | null;
        textPlacement?: TextPlacement;
    }>;
    coverKey: string | null;
    /**
     * The Format the Book was drawn in (ADR 0012), so every Edition lays
     * the page out at the shape the art was made for. Absent on a Book made
     * before Formats existed, which was always portrait.
     */
    format?: "portrait" | "landscape" | "square";
    /**
     * The pinned bindings, frozen permanently (ADR 0002). A composed Story
     * (ADR 0009) pinned no Skeleton version — its Arc was frozen in the
     * Blueprint instead — so this is null for every Book made from one.
     */
    skeletonVersionId: string | null;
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
    /**
     * Whether every Edition of this Book carries the free-tier mark (ADR
     * 0004), frozen at Finalise with the rest of it (ADR 0002): a Book made
     * before its Guardian paid keeps its mark after (SM12). A Book made
     * before this was frozen was made on the free tier.
     */
    watermark: boolean("watermark").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * One row per recorded (re-)read of a Book — the retention proxy (S13).
 * A `book` row is never updated (ADR 0002), so the tally lives in its own
 * table rather than as a counter column on `book`: the frozen row stays
 * literally untouched, and each read keeps its timestamp for later
 * instrumentation. The re-read count is simply the number of rows.
 */
export const bookRead = pgTable("book_read", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    bookId: text("book_id")
        .notNull()
        .references(() => book.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at").defaultNow().notNull(),
});
