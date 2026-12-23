import {
    boolean,
    index,
    jsonb,
    pgTable,
    real,
    text,
    timestamp,
} from "drizzle-orm/pg-core";

import { child, profileVersion } from "./child";
import { story, type StorySettingsRecord } from "./story";

/**
 * A Film is a made, immutable thing (ADR 0014, ADR 0002 applied to Films):
 * everything it was made from is copied into `content` in one write, and
 * nothing afterwards — a Profile edit, a Page regenerated on some other
 * Story, a new Voice list — can reach it, because nothing ever updates a
 * `film` row.
 *
 * Two shapes, by how the Film moves: a Camera-Move Film (before SM17) is
 * its Pages' baked frames; a generated-motion Film is its Shots, each a
 * still animated by the video model. Both open on the Cover.
 */
type FilmCover = {
    /** Its baked frame (title over the art), and how long it is on screen. */
    frameKey: string;
    seconds: number;
};

export type CameraMoveFilmContent = {
    title: string | null;
    cover: FilmCover;
    /**
     * Pages in the order they play, each with the words on its frame, the
     * frame and Narration it was cut from (private bucket) and how long it
     * stays on screen.
     */
    pages: Array<{
        pageNumber: number;
        text: string;
        frameKey: string;
        narrationKey: string | null;
        seconds: number;
    }>;
};

export type GeneratedFilmContent = {
    title: string | null;
    cover: FilmCover;
    /**
     * Shots in the order they play (SM19): the words spoken, the still and
     * Motion Note it was animated from, the clip and Narration it was cut
     * from (private bucket) and how long it runs.
     */
    shots: Array<{
        shotNumber: number;
        text: string;
        stillKey: string;
        motionNote: string;
        clipKey: string;
        narrationKey: string;
        seconds: number;
    }>;
};

export type FilmContent = CameraMoveFilmContent | GeneratedFilmContent;

/**
 * How a Film moves (SM7): its Pages' still frames panned by a Camera Move,
 * as every Film made before the animated Film was; or generated motion, one
 * Shot per Beat (SM17 onward).
 */
export const FILM_MOTIONS = ["camera_move", "generated"] as const;
export type FilmMotion = (typeof FILM_MOTIONS)[number];

export const film = pgTable(
    "film",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        /** The Child is the root (ADR 0001): deletion cascades from `child`. */
        childId: text("child_id")
            .notNull()
            .references(() => child.id, { onDelete: "cascade" }),
        /**
         * One Film per Story. The render's `store` step inserts and does
         * nothing on a conflict, so a re-run never touches a made Film.
         */
        storyId: text("story_id")
            .notNull()
            .unique()
            .references(() => story.id, { onDelete: "cascade" }),
        /** The Profile Version current when the Story was made, pinned. */
        profileVersionId: text("profile_version_id")
            .notNull()
            .references(() => profileVersion.id),
        content: jsonb("content").$type<FilmContent>().notNull(),
        format: text("format").$type<StorySettingsRecord["format"]>().notNull(),
        /** The Voice it is read in: an id from `NARRATION_VOICES`. */
        voice: text("voice").notNull(),
        mood: text("mood").$type<StorySettingsRecord["mood"]>().notNull(),
        /** Whether the Mood's Ambience plays under the Voice. */
        ambience: boolean("ambience").notNull(),
        /** Measured from the rendered mp4, never estimated. */
        durationSeconds: real("duration_seconds").notNull(),
        /** Key of the mp4 in the PRIVATE bucket, served by signed URL. */
        storageKey: text("storage_key").notNull(),
        /**
         * Whether its frames carry the free-tier stamp (ADR 0004). Never on
         * a generated-motion Film, which sign-up Credits cannot reach.
         */
        watermark: boolean("watermark").notNull(),
        /** How it moves. Every Film made before SM17 is a Camera Move. */
        motion: text("motion")
            .$type<FilmMotion>()
            .notNull()
            .default("camera_move"),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [index("film_childId_idx").on(table.childId)],
);
