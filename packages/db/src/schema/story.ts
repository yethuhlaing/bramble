import { defineRelationsPart } from "drizzle-orm";
import {
    type AnyPgColumn,
    boolean,
    index,
    integer,
    jsonb,
    pgTable,
    real,
    text,
    timestamp,
    uniqueIndex,
} from "drizzle-orm/pg-core";

import { child, profileVersion } from "./child";

/**
 * The Scenario catalogue and its versioned, clinically signed-off Skeletons.
 *
 * A Skeleton version is immutable once live: edits create a new version. The
 * sign-off (reviewed_by/reviewed_at) and the sample-output review are both
 * recorded here so going live is auditable. The Skeleton content itself is
 * jsonb validated by `skeletonSchema` from @bramble/story at authoring time.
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
         * `intakeQuestionsSchema` from @bramble/story and validated in the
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
        /** The authored Skeleton, shaped by @bramble/story skeletonSchema. */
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

/**
 * ADR 0002: draft → generating → ready_for_review → finalised, ↘ failed.
 *
 * A Film (ADR 0014) is drawn, then waits twice for the Guardian:
 * draft → generating (drawing) → storyboard → animating → film_review →
 * film_ready (finished), ↘ failed. `storyboard` and `film_review` wait for
 * the Guardian; `film_ready` means its `film` row exists. A Camera-Move
 * Film made before SM17 went straight from generating to film_ready.
 */
export const STORY_STATUSES = [
    "draft",
    "generating",
    "ready_for_review",
    "finalised",
    "storyboard",
    "animating",
    "film_review",
    "film_ready",
    "failed",
] as const;
export type StoryStatus = (typeof STORY_STATUSES)[number];

/**
 * The Form a Story is becoming (ADR 0013): a Book, or a Film. Orthogonal to
 * `kind` (short or full). Fixed when the Story starts; no procedure changes
 * it, and the Book flow refuses a Film past `story.get`.
 */
export const STORY_FORMS = ["book", "film"] as const;
export type StoryForm = (typeof STORY_FORMS)[number];

/** Typed IntakeAnswers (S3): engine variables keyed by question key. */
export type StoryIntakeAnswers = Record<string, string | boolean>;

/** The Parent Letter (S6), shaped by `parentLetterSchema` in @bramble/story. */
export type StoryParentLetter = {
    whatItDoes: string;
    howToUse: string;
    conversationPrompts: string[];
};

/**
 * How a Story's Scenario was reached (E17.2): the Mapping from a Situation,
 * at what confidence, and whether a Guardian overrode what the Composer
 * proposed. Shaped by `storyMappingSchema` in @bramble/story.
 */
export type StoryMapping = {
    source: "composer" | "catalogue";
    scenarioId: string;
    slug: string;
    confidence: number | null;
    overridden: boolean;
    proposedSlug: string | null;
};

/**
 * The Brief (E17.1, revised): what the Conversation gathered, or what a
 * Template prefilled. Shaped by `storyBriefSchema` in @bramble/story. The
 * agent chooses its own labels, so this is deliberately not a fixed field
 * set — see ADR 0009.
 */
export type StoryBrief = {
    summary: string;
    notes: Array<{ label: string; value: string }>;
    /**
     * The Story Settings (ADR 0012), shaped by `storySettingsSchema` in
     * @bramble/story. Absent on a Brief written before they existed, which
     * reads as every default.
     */
    settings?: {
        format: "portrait" | "landscape" | "square";
        mood: "gentle" | "playful" | "brave" | "cosy" | "silly";
        setting: "everyday" | "nature" | "dreamlike" | "adventure";
        light: "morning" | "daylight" | "golden_hour" | "dusk" | "night";
        season: "spring" | "summer" | "autumn" | "winter";
    };
};

/** The Settings as frozen on a Blueprint: the same shape as the Brief's. */
export type StorySettingsRecord = NonNullable<StoryBrief["settings"]>;

/**
 * The Blueprint (E17.5) as confirmed before generation, frozen at `start`.
 * Rendered by `buildBlueprint` in @bramble/story from the Brief and the
 * composed Arc; this is the record of what the Guardian was shown, for the
 * audit log (12.9), and the only record of the Arc a composed Story was
 * generated from.
 *
 * Several fields are optional, and all of them for the same reason: Stories
 * made before ADR 0009 carry a Blueprint rendered from a pinned Skeleton and
 * a catalogue Scenario. They are read back as they were written — a frozen
 * Blueprint is a record of what someone confirmed, so it is never migrated
 * into a shape they did not see.
 */
/**
 * The Storyline (SM3): the Shape, the premise and the Takeaway a Guardian
 * read above the Arc, and whether the heavy-topic lock held it to Hard
 * feeling. Shaped by `@bramble/story`'s `Storyline`.
 */
export type StoryStoryline = {
    shape: string;
    premise: string;
    takeaway: string | null;
    locked: boolean;
};

export type StoryBlueprint = {
    kind: string;
    /** The Storyline as confirmed. Absent on Stories predating SM3. */
    storyline?: StoryStoryline;
    /** The working title the agent proposed. Absent before ADR 0009. */
    title?: string;
    /** What this Story is about, from the Brief. Absent before ADR 0009. */
    summary?: string;
    /** The Template this began from, if any. Null for a composed Story. */
    template?: {
        id: string;
        slug: string;
        title: string;
    } | null;
    /** How the Scenario was reached. Only on Stories predating ADR 0009. */
    scenario?: {
        id: string;
        slug: string;
        title: string;
        source: "composer" | "catalogue";
        confidence: number | null;
        overridden: boolean;
    };
    cast: string[];
    /**
     * Each line is either one the agent wrote for this Child or the plain
     * arc's line for that position. `source` says which, because "a model
     * wrote this page's plan" and "it fell back" are different facts and the
     * audit log must be able to tell them apart.
     */
    arc: Array<{
        beatId: string;
        label: string;
        line: string;
        source?: "composed" | "authored";
    }>;
    /** The Scenario's blurb. Only on Stories predating ADR 0009. */
    doing?: string;
    lexicon: Array<{ canonical: string; family: string }>;
    /** The Brief's notes, correctable on the Blueprint. */
    notes?: Array<{ label: string; value: string }>;
    /** The Intake as answered. Only on Stories predating ADR 0009. */
    answers?: Array<{ key: string; label: string; value: string | boolean }>;
    /** Whether any arc line was composed. Absent on Stories predating it. */
    composed?: boolean;
    /** Composed lines refused before the Guardian saw them, and why. */
    rejected?: Array<{ beatId: string; reason: string; terms?: string[] }>;
    /** The Story Settings as confirmed (ADR 0012). Absent before they existed. */
    settings?: StorySettingsRecord;
    /**
     * The Voice a Film is narrated in (ADR 0013): a sixth Story Setting,
     * present only on a Film's Blueprint. An id from `NARRATION_VOICES`.
     */
    voice?: string;
    /** Whether a Film carries an Ambience track under the Voice. Film only. */
    ambience?: boolean;
};

/**
 * What animating a Film (SM19) made of its Story beyond its Shots: the
 * Cover's baked frame, the Book's back matter the Film leaves out, and the
 * assembled Film the Guardian reviews before accepting it. Null until the
 * Film is cut; on accept it is frozen into the `film` row.
 *
 * Camera-Move Films made before SM17 wrote an older shape here; nothing
 * reads it any more — their `film` rows carry everything they are.
 */
export type StoryFilmContent = {
    /** Private-bucket key of the Cover's frame: title over the art. */
    coverFrameKey: string;
    /**
     * The Book's back matter the Film does not carry. The Parent Letter is
     * written and stored exactly as a Book's — a Guardian may still read
     * it — but it is for the Guardian, never on the Child's screen.
     */
    excluded: Array<"parent_letter">;
    /** The assembled mp4 in the private bucket, and its measured length. */
    cut: { storageKey: string; durationSeconds: number };
};

/**
 * A Shot's motion assets (SM19), on its Page row: the spoken Narration and
 * its measured length, and the clip the video model animated, all in the
 * private bucket under the Child's prefix. Filled step by step, so a
 * resumed run keeps what an earlier one made. Null until animated.
 *
 * `frameKey` is a Camera-Move Film's baked frame, from before SM17.
 */
export type PageFilmContent = {
    frameKey?: string;
    narrationKey?: string;
    /** Measured from the audio, never estimated. */
    narrationSeconds?: number;
    /** The generated clip, as the video model returned it. */
    clipKey?: string;
    /** The length the clip was animated for, from the clip-length rule. */
    clipSeconds?: number;
};

/**
 * A Story is mutable (ADR 0002) and pins its Skeleton version and Profile
 * Version at creation: a later Profile edit never alters it. The Child is the
 * root (ADR 0001), so deletion cascades from `child`, never from an owner.
 */
export const story = pgTable(
    "story",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        childId: text("child_id")
            .notNull()
            .references(() => child.id, { onDelete: "cascade" }),
        /**
         * The catalogue Template this Story began from, or null for one
         * composed from a conversation (ADR 0009). Provenance only: a
         * Template prefills the Brief and the Story is then composed exactly
         * as any other is.
         */
        scenarioId: text("scenario_id").references(() => scenario.id),
        /**
         * The pinned Skeleton version, for Stories made before ADR 0009. A
         * composed Story has no authored Skeleton to pin: its Arc is frozen
         * in the Blueprint instead, which is what generation reads.
         */
        skeletonVersionId: text("skeleton_version_id").references(
            () => skeletonVersion.id,
        ),
        profileVersionId: text("profile_version_id")
            .notNull()
            .references(() => profileVersion.id),
        status: text("status").$type<StoryStatus>().default("draft").notNull(),
        /** Book or Film (ADR 0013). Existing rows are Books. */
        form: text("form").$type<StoryForm>().default("book").notNull(),
        /**
         * Short or full, for a Film (ADR 0013): the Film flow fixes the kind
         * at `film.start`, before there is a Blueprint to carry it. A Book
         * carries its kind in the Blueprint frozen at `story.start`, so this
         * is null on a Book.
         */
        kind: text("kind").$type<"short" | "full">(),
        /**
         * Title, dedication and Parent Letter (S6): generated by the Story
         * job after the Pages, then editable by the Guardian. They live on
         * the Story row, not on a Page, so regenerating a Page (S10) can
         * never touch an edit. Null until generation reaches them.
         */
        title: text("title"),
        dedication: text("dedication"),
        /** Shaped by `parentLetterSchema` from @bramble/story. */
        parentLetter: jsonb("parent_letter").$type<StoryParentLetter>(),
        /**
         * The Intake as answered, for a Story made before ADR 0009 against
         * a Scenario's authored questions. A composed Story has none: what
         * it knows is in the Brief.
         */
        intakeAnswers: jsonb("intake_answers")
            .$type<StoryIntakeAnswers>()
            .notNull()
            .default({}),
        /**
         * What the Conversation gathered (E17.1, revised), or what a
         * Template prefilled. The input composition reads, and the record of
         * what was asked for. Null for a Story made before ADR 0009.
         */
        brief: jsonb("brief").$type<StoryBrief>(),
        /**
         * The Situation (E17.1): what the Guardian typed into the Composer,
         * verbatim. The audit record of what was asked for. Null when the
         * Story began from a catalogue tap with nothing typed.
         */
        situationText: text("situation_text"),
        /** How the Scenario was reached (E17.2). Null for Stories older than the Composer. */
        mapping: jsonb("mapping").$type<StoryMapping>(),
        /** What was shown and confirmed before generation, frozen at `generate` (E17.5). */
        blueprint: jsonb("blueprint").$type<StoryBlueprint>(),
        /** Guardian-facing reason, set exactly when status is "failed". */
        failureReason: text("failure_reason"),
        /**
         * Stable code for that reason (`describeFailure` in @bramble/api).
         * The Story screen reads it rather than the prose: a safety refusal
         * shows nothing half-made, while any other failure may offer the
         * Pages that did come out and a way to finish the rest.
         */
        failureCode: text("failure_code"),
        /**
         * Content-addressed `@bramble/storage` key of the Cover art (S8),
         * in the private bucket. Regeneration points this at a NEW key; the
         * old object is never overwritten.
         */
        coverKey: text("cover_key"),
        /**
         * The Cover's Scene Note (ADR 0012): what the illustrator is told
         * to draw on the Cover. The title is never lettered into the art;
         * the reader and every Edition set it over the Cover's Text Well.
         */
        coverSceneNote: text("cover_scene_note"),
        /** What animating made beyond the Shots (SM19). Null on a Book. */
        filmContent: jsonb("film_content").$type<StoryFilmContent>(),
        /**
         * The failed Film Story this one tries again (FM6, ADR 0013):
         * `film.retry` clones the frozen Blueprint and Brief into a new
         * Story rather than reusing the failed one, which stays in the
         * record, hidden from the Library. Unique, so a Story is tried
         * again at most once and a second "Try again" finds the first.
         */
        retryOfStoryId: text("retry_of_story_id")
            .unique()
            .references((): AnyPgColumn => story.id, { onDelete: "set null" }),
        /**
         * How many Page TEXT regenerations this Story has used (S10), checked
         * against the tier's retry budget so the under-15% regeneration
         * target is measurable. Art retries (S9) keep their own counter.
         */
        textRetryCount: integer("text_retry_count").default(0).notNull(),
        /**
         * How many times a Guardian has regenerated a single Page's
         * illustration (S9). The regeneration-rate metric reads this, and
         * the retry budget (S10) bounds it alongside the text counter.
         */
        illustrationRetryCount: integer("illustration_retry_count")
            .default(0)
            .notNull(),
        createdAt: timestamp("created_at").defaultNow().notNull(),
        updatedAt: timestamp("updated_at")
            .defaultNow()
            .$onUpdate(() => /* @__PURE__ */ new Date())
            .notNull(),
    },
    (table) => [index("story_childId_idx").on(table.childId)],
);

/** Which band of the picture the page's words are set over. */
export type TextPlacement = "top" | "bottom";

export const page = pgTable(
    "page",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        storyId: text("story_id")
            .notNull()
            .references(() => story.id, { onDelete: "cascade" }),
        pageNumber: integer("page_number").notNull(),
        beatId: text("beat_id").notNull(),
        variantId: text("variant_id").notNull(),
        text: text("text").notNull(),
        /**
         * The Scene Note (ADR 0012): what the illustrator is told about this
         * page, written by the writer alongside the text. The page's words
         * are never sent to the illustrator. Null on a page written before
         * Scene Notes existed, or after a Guardian edits the words, so the
         * next illustration writes a fresh one.
         */
        sceneNote: text("scene_note"),
        /**
         * Content-addressed `@bramble/storage` key of this Page's scene art
         * (S8), in the private bucket. Null until illustrated; regeneration
         * points at a NEW key, never overwrites.
         */
        artKey: text("art_key"),
        /**
         * Where the words sit on this Page: over the Text Well at the
         * bottom of the picture, which every illustration is drawn to leave
         * quiet, or at the top. A Guardian's choice per page in the Preview;
         * frozen into the Book at Finalise and honoured by every Edition.
         */
        textPlacement: text("text_placement")
            .$type<TextPlacement>()
            .notNull()
            .default("bottom"),
        /**
         * The Motion Note (SM17): what moves in this Shot's still, written
         * by the writer beside the Scene Note and editable on the
         * Storyboard. Null on a Book's Page.
         */
        motionNote: text("motion_note"),
        /** This Shot's Narration and clip on a Film (SM19). Null on a Book. */
        filmContent: jsonb("film_content").$type<PageFilmContent>(),
        createdAt: timestamp("created_at").defaultNow().notNull(),
        updatedAt: timestamp("updated_at")
            .defaultNow()
            .$onUpdate(() => /* @__PURE__ */ new Date())
            .notNull(),
    },
    (table) => [
        uniqueIndex("page_storyId_pageNumber_idx").on(
            table.storyId,
            table.pageNumber,
        ),
    ],
);

/**
 * An unmapped Situation (E17.8): what a Guardian typed when no Scenario fit
 * at acceptable confidence, kept verbatim as a content-ops signal — the
 * catalogue's gaps, in the Guardians' own words. Like the Waitlist, it has no
 * Child reference and no relations: a signal about the catalogue, not a
 * record about a child. Append-only; read with SQL when the coverage gate
 * (20.0) is reported.
 */
export const situationSignal = pgTable("situation_signal", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    situationText: text("situation_text").notNull(),
    /** The Age Band the Composer was mapping for; which shelf had the gap. */
    ageBand: text("age_band"),
    /** The nearest Scenario the Composer could offer, and how near it was. */
    nearestSlug: text("nearest_slug"),
    confidence: real("confidence"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const storyRelations = defineRelationsPart(
    { scenario, skeletonVersion, story, page, child, profileVersion },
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
        story: {
            child: r.one.child({
                from: r.story.childId,
                to: r.child.id,
            }),
            scenario: r.one.scenario({
                from: r.story.scenarioId,
                to: r.scenario.id,
            }),
            skeletonVersion: r.one.skeletonVersion({
                from: r.story.skeletonVersionId,
                to: r.skeletonVersion.id,
            }),
            profileVersion: r.one.profileVersion({
                from: r.story.profileVersionId,
                to: r.profileVersion.id,
            }),
            pages: r.many.page({
                from: r.story.id,
                to: r.page.storyId,
            }),
        },
        page: {
            story: r.one.story({
                from: r.page.storyId,
                to: r.story.id,
            }),
        },
    }),
);
