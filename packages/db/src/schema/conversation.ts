import { defineRelationsPart } from "drizzle-orm";
import {
    boolean,
    index,
    jsonb,
    pgTable,
    text,
    timestamp,
} from "drizzle-orm/pg-core";

import { child } from "./child";
import {
    scenario,
    story,
    type StoryBrief,
    type StoryForm,
    type StoryStoryline,
} from "./story";

/**
 * A Conversation: one thread between a Guardian and the product, kept.
 *
 * The Conversation used to be stateless — the browser carried the transcript
 * and the Brief, and nothing existed until `story.start`. That made the
 * front door unaddressable: every telling lived at `/stories/new`, a reload
 * lost it, and there was no way back to what had already been said.
 *
 * So the thread is a row. It is the **memory layer** for one telling: the
 * turns in order, and the Brief as the agent has understood it so far. Each
 * turn is appended server-side and the Brief is re-read from here rather
 * than from the browser, which also means the client can no longer hand the
 * gate a transcript it never actually said.
 *
 * A thread outlives the Story it produces (`storyId`), so "the conversation
 * that made this book" is answerable, and a Guardian can open an old thread
 * and tell it again differently.
 */

/** One line of a kept Conversation. Shaped by `conversationTurnSchema`. */
export type ConversationTurn = {
    role: "guardian" | "agent";
    text: string;
};

/**
 * How a thread ended, when it ended for a reason other than making a Story.
 * `routed` is Crisis Routing (17.3): the thread is closed and no Story can
 * come from it.
 */
export const CONVERSATION_STATUSES = [
    "open",
    "ready",
    "started",
    "routed",
] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const storyConversation = pgTable(
    "story_conversation",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        childId: text("child_id")
            .notNull()
            .references(() => child.id, { onDelete: "cascade" }),
        /**
         * What this thread is called in a list: the Guardian's opening line,
         * trimmed. Their words, never a generated label — a list of threads
         * is a memory aid, and the thing they remember is what they typed.
         */
        title: text("title"),
        status: text("status")
            .$type<ConversationStatus>()
            .default("open")
            .notNull(),
        /**
         * Which flow this thread belongs to (ADR 0013): the Home lists Film
         * threads under the Film door, and a thread is never handed to the
         * other flow's router.
         */
        form: text("form").$type<StoryForm>().default("book").notNull(),
        /** Every turn, oldest first. Appended server-side, never replaced. */
        transcript: jsonb("transcript")
            .$type<ConversationTurn[]>()
            .notNull()
            .default([]),
        /** What the agent has understood so far. The memory, in one object. */
        brief: jsonb("brief").$type<StoryBrief>(),
        /**
         * The plan written from the Brief, as last rendered. Kept so
         * reopening a thread at the Blueprint costs no model call.
         */
        arc: jsonb("arc").$type<unknown>(),
        /**
         * The Storyline written with that plan (SM3): Shape, premise,
         * Takeaway, and the heavy-topic lock the server decided. The lock
         * lives here, never in a browser, so a confirm can be checked
         * against it. Edits to the premise and the Takeaway (SM5) are
         * written back here. Null until a plan is written.
         */
        storyline: jsonb("storyline").$type<StoryStoryline>(),
        /**
         * The Film's choices (ADR 0013), on a Film thread only. A Film is
         * made blind, so every Story Setting, the Voice and the Ambience
         * switch are explicit choices the Guardian confirms on the Blueprint
         * before `film.generate` will run. The Story Settings themselves
         * live in `brief.settings`, as a Book's do; these two are the
         * settings only a Film has, and the flag is the confirmation.
         */
        voice: text("voice"),
        ambience: boolean("ambience"),
        settingsConfirmed: boolean("settings_confirmed")
            .default(false)
            .notNull(),
        /** The Template this thread began from, if any. Provenance only. */
        scenarioId: text("scenario_id").references(() => scenario.id),
        /** The Story this thread produced, once one was started. */
        storyId: text("story_id").references(() => story.id, {
            onDelete: "set null",
        }),
        createdAt: timestamp("created_at").defaultNow().notNull(),
        updatedAt: timestamp("updated_at")
            .defaultNow()
            .$onUpdate(() => /* @__PURE__ */ new Date())
            .notNull(),
    },
    (table) => [
        index("story_conversation_childId_idx").on(table.childId),
        index("story_conversation_storyId_idx").on(table.storyId),
    ],
);

export const storyConversationRelations = defineRelationsPart(
    { storyConversation, child, scenario, story },
    (r) => ({
        storyConversation: {
            child: r.one.child({
                from: r.storyConversation.childId,
                to: r.child.id,
            }),
            scenario: r.one.scenario({
                from: r.storyConversation.scenarioId,
                to: r.scenario.id,
            }),
            story: r.one.story({
                from: r.storyConversation.storyId,
                to: r.story.id,
            }),
        },
    }),
);
