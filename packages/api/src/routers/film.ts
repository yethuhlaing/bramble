import { NARRATION_VOICES, narrationVoice } from "@bramble/ai/voices";
import type { Database } from "@bramble/db";
import { storyConversation } from "@bramble/db/schema/conversation";
import { film } from "@bramble/db/schema/film";
import { story, type StoryBlueprint } from "@bramble/db/schema/story";
import type { Storage, StorageKey } from "@bramble/storage";
import {
    buildBlueprint,
    formatSchema,
    lightSchema,
    moodSchema,
    resolveStorySettings,
    seasonSchema,
    settingSchema,
    situationFrom,
    skeletonKindSchema,
    storedStoryline,
    type Blueprint,
} from "@bramble/story";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { engineProfileFrom } from "../composer";
import type { Context } from "../context";
import {
    saveThread,
    threadOrThrow,
    type ConversationRow,
} from "../conversation";
import { childProcedure } from "../procedures/child";
import { router } from "../index";
import { storedLock } from "../storyline";
import { resolveTier } from "../tier";
import { downloadFileName, EDITION_URL_TTL_SECONDS } from "./edition";
import {
    acceptStoredArc,
    assertCharacterSheetExists,
    currentProfileOrThrow,
    getStoryOrThrow,
    templateOf,
} from "./story";

/**
 * The Film surface (ADR 0013, amended): one Conversation, forked at the
 * Blueprint.
 *
 * A Film is made from the same Profile, Character Sheet, Brief and Arc as a
 * Book, by the same Conversation (ADR 0010) and, from `story.plan`, the same
 * composer. The Guardian talks through the Story router's converse
 * procedures, reads the plan, and chooses Film on the Blueprint. What this
 * router owns is what happens from there: `start` forks the thread into a
 * Film and makes its draft Story; the Blueprint shows every Story Setting
 * plus the Voice and the Ambience switch as explicit choices;
 * `confirmSettings` records them; `generate` refuses until it has, then
 * freezes the Blueprint and publishes. There is no Preview, no edit, no
 * regenerate, no Revision and no Finalise here, by design, and `story.ts`
 * refuses a Film at each of its own.
 *
 * Once made, a Film is a `film` row (FM6) that never changes: `getFilm`
 * reads it and `signedUrl` serves its mp4 by short-lived link, as an
 * Edition is served (FM7). A Film that failed is tried again by `retry`,
 * which makes a new Story from the frozen Blueprint (ADR 0013).
 *
 * Authority is the Guardianship lookup in `childProcedure` (ADR 0001). A
 * Clinician with the Child on a Caseload has the same right in the spec;
 * there is no Clinician or Caseload in the schema yet, so until there is
 * the Guardianship is the one authority.
 */

/** The Blueprint a Film is made from: the Book's, plus the two Film choices. */
export type FilmBlueprint = Blueprint & { voice: string; ambience: boolean };

/** The reader when the Guardian has not chosen: the first committed Voice. */
export const DEFAULT_VOICE = NARRATION_VOICES[0]!.id;

/**
 * The five Story Settings, every one required (ADR 0013): a Film's Blueprint
 * is an explicit choice per axis, never a default taken silently. The
 * Book's `storySettingsSchema` defaults each axis, which is right for a
 * Brief and wrong for a confirmation.
 */
const confirmedSettingsSchema = z.object({
    format: formatSchema,
    mood: moodSchema,
    setting: settingSchema,
    light: lightSchema,
    season: seasonSchema,
});

function filmThreadOrThrow(
    db: Database,
    childId: string,
    conversationId: string,
): Promise<ConversationRow> {
    return threadOrThrow(db, childId, conversationId).then((thread) => {
        if (thread.form !== "film") {
            throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message:
                    "This conversation is making a Book: the Film flow cannot continue it",
            });
        }
        return thread;
    });
}

/** The Film Story a thread was started with. Every Film thread has one. */
async function filmStoryOf(db: Database, thread: ConversationRow) {
    if (!thread.storyId) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    }
    return getStoryOrThrow(db, thread.storyId, thread.childId);
}

/** The thread that is making a Film Story. */
async function threadOfFilmStory(
    db: Database,
    storyId: string,
): Promise<ConversationRow> {
    const [thread] = await db
        .select()
        .from(storyConversation)
        .where(
            and(
                eq(storyConversation.storyId, storyId),
                eq(storyConversation.form, "film"),
            ),
        )
        .limit(1);
    if (!thread) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    }
    return thread;
}

/**
 * The Film Story one of this router's reads or writes is about. A Book
 * Story is not here: NOT_FOUND, as a Story under another Child would be.
 */
async function filmStoryOrThrow(
    db: Database,
    storyId: string,
    childId: string,
) {
    const existing = await getStoryOrThrow(db, storyId, childId);
    if (existing.form !== "film") {
        throw new TRPCError({ code: "NOT_FOUND", message: "Story not found" });
    }
    return existing;
}

/**
 * A made Film of this Child's. Scoped by `childId` as well as by id, so a
 * Film under another Child is NOT_FOUND — never FORBIDDEN, since saying it
 * exists is itself a leak — and its mp4 cannot be signed from here.
 */
async function filmOrThrow(db: Database, filmId: string, childId: string) {
    const [row] = await db
        .select()
        .from(film)
        .where(and(eq(film.id, filmId), eq(film.childId, childId)))
        .limit(1);
    if (!row) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Film not found" });
    }
    return row;
}

/**
 * The Story that tried this failed one again, if any, and the thread now
 * pointing at it. A failed Film is tried again at most once (FM6).
 */
async function retryOf(
    db: Database,
    storyId: string,
): Promise<{ storyId: string; conversationId: string | null } | null> {
    const [again] = await db
        .select({ id: story.id })
        .from(story)
        .where(eq(story.retryOfStoryId, storyId))
        .limit(1);
    if (!again) return null;
    const [thread] = await db
        .select({ id: storyConversation.id })
        .from(storyConversation)
        .where(eq(storyConversation.storyId, again.id))
        .limit(1);
    return { storyId: again.id, conversationId: thread?.id ?? null };
}

/** A made Film as the player and the shelf see it: no storage keys. */
export function madeFilmView(row: typeof film.$inferSelect) {
    return {
        id: row.id,
        storyId: row.storyId,
        title: row.content.title,
        format: row.format,
        durationSeconds: row.durationSeconds,
        watermark: row.watermark,
        voice: row.voice,
        mood: row.mood,
        ambience: row.ambience,
        createdAt: row.createdAt,
    };
}

/** A short-lived link to a Film's mp4, the lifetime an Edition's has. */
export async function signFilm(
    storage: Storage,
    row: { storageKey: string },
): Promise<{ url: string; expiresAt: Date; expiresInSeconds: number }> {
    const url = await storage.signedUrl(
        "private",
        row.storageKey as StorageKey,
        EDITION_URL_TTL_SECONDS,
    );
    return {
        url,
        expiresAt: new Date(Date.now() + EDITION_URL_TTL_SECONDS * 1000),
        expiresInSeconds: EDITION_URL_TTL_SECONDS,
    };
}

/**
 * The Film's Blueprint as the Guardian sees it and as it is frozen: one
 * function, so what `blueprint` returns and what `generate` records cannot
 * drift. Rendered from the thread rather than from the browser — the Brief
 * the Conversation wrote, the Arc `story.plan` saved — so the plan a
 * Guardian confirmed is the plan that is made.
 */
async function renderFilmBlueprint(
    db: Database,
    child: { id: string; currentProfileVersionId: string | null },
    thread: ConversationRow,
    existing: { kind: "short" | "full" | null },
): Promise<{
    blueprint: FilmBlueprint;
    profileVersionId: string;
}> {
    if (!thread.brief) {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
                "Tell the story first: there is nothing to plan a Film from yet",
        });
    }
    const arc = acceptStoredArc(thread.arc);
    if (!arc) {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "This Film has no plan yet",
        });
    }
    const profile = await currentProfileOrThrow(db, child);
    const template = await templateOf(db, thread.scenarioId);
    const blueprint = buildBlueprint({
        kind: existing.kind ?? "short",
        brief: {
            ...thread.brief,
            settings: resolveStorySettings(thread.brief.settings),
        },
        profile: engineProfileFrom(profile),
        arc,
        sensitivities: profile.sensitivities,
        template,
        // The Storyline and the heavy-topic lock as the plan wrote them and
        // the Guardian edited them (SM3, SM5), re-checked here, so what
        // `generate` freezes passed the checks at the moment it was frozen.
        storyline: storedStoryline(thread.storyline) ?? undefined,
        locked: storedLock(thread),
    });
    return {
        blueprint: {
            ...blueprint,
            voice: thread.voice ?? DEFAULT_VOICE,
            ambience: thread.ambience ?? true,
        },
        profileVersionId: profile.id,
    };
}

/**
 * The free tier is the complete short Film (ADR 0004); a FULL Film is for
 * a Guardian who has bought Credits (SM12). The Book's kind is gated by its
 * price since SM10; the Film keeps this door until SM17 charges it in
 * Credits.
 */
async function assertKindAllowed(
    ctx: Pick<Context, "session" | "db">,
    kind: "full" | "short",
): Promise<void> {
    if (kind !== "full") return;
    if ((await resolveTier(ctx)) !== "paid") {
        throw new TRPCError({
            code: "FORBIDDEN",
            message:
                "A full Film needs Credits bought; the free tier tells the complete short story",
        });
    }
}

export const filmRouter = router({
    /**
     * The fork: an existing Conversation under this Child, talked and
     * planned, becomes a Film telling. Sets the thread's Form to `film`,
     * makes the draft Film Story and links the two. The Story stays `draft`
     * until `generate`.
     *
     * Refused on a thread that is `started` or `routed`, that already holds
     * a Story, or that has no Brief or Arc yet: a Film is planned before it
     * is started. Idempotent on a thread already forked to a Film whose
     * Story is still a draft, which is also what carries threads opened by
     * the old Film door.
     *
     * Kind follows the Book's rule (ADR 0004): the free tier is the
     * complete short Film, which the render stamps; a full Film is for a
     * Guardian who has bought Credits (SM12).
     */
    start: childProcedure
        .input(
            z.object({
                conversationId: z.string().min(1),
                kind: skeletonKindSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const thread = await threadOrThrow(
                ctx.db,
                ctx.child.id,
                input.conversationId,
            );
            if (thread.storyId) {
                const existing = await getStoryOrThrow(
                    ctx.db,
                    thread.storyId,
                    ctx.child.id,
                );
                if (
                    thread.form === "film" &&
                    existing.status === "draft" &&
                    thread.status !== "routed"
                ) {
                    return { storyId: existing.id, conversationId: thread.id };
                }
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This conversation already made a story. Start a new one to tell it again.",
                });
            }
            if (thread.status === "routed") {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "This conversation was closed and routed to resources: no Film can be made from it",
                });
            }
            if (thread.status === "started") {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message: "This conversation is already being made",
                });
            }
            if (!thread.brief) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "Tell the story first: there is nothing to make a Film from yet",
                });
            }
            if (!acceptStoredArc(thread.arc)) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message: "This Film has no plan yet",
                });
            }
            await assertKindAllowed(ctx, input.kind);
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            // A Film cannot be drawn without the Hero's likeness any more
            // than a Book can, and the Guardian can fix that now.
            await assertCharacterSheetExists(ctx.db, profile.id);

            const [row] = await ctx.db
                .insert(story)
                .values({
                    childId: ctx.child.id,
                    profileVersionId: profile.id,
                    form: "film",
                    kind: input.kind,
                    intakeAnswers: {},
                })
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            await saveThread(ctx.db, thread.id, {
                form: "film",
                storyId: row.id,
            });
            return { storyId: row.id, conversationId: thread.id };
        }),

    /**
     * The Film's Blueprint: the Book's, plus the Voice (the first committed
     * one until chosen), the Ambience switch (on until turned off) and
     * whether the Guardian has confirmed the lot. Free, like the Book's:
     * no model is called. The plan comes from `story.plan`, which is shared.
     */
    blueprint: childProcedure
        .input(z.object({ conversationId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const thread = await filmThreadOrThrow(
                ctx.db,
                ctx.child.id,
                input.conversationId,
            );
            const existing = await filmStoryOf(ctx.db, thread);
            const { blueprint } = await renderFilmBlueprint(
                ctx.db,
                ctx.child,
                thread,
                existing,
            );
            return {
                blueprint,
                settingsConfirmed: thread.settingsConfirmed,
                /** The readers on offer, for the picker. */
                voices: NARRATION_VOICES,
            };
        }),

    /**
     * Records the Guardian's explicit choices on the thread (ADR 0013):
     * every Story Setting into the Brief, as a Book's are, plus the Voice
     * and the Ambience switch, which only a Film has. Sets the confirmation
     * `generate` requires. Voice is a choice of reader and has no Influence
     * on the writer or the illustrator, so it does not enter the Brief.
     */
    confirmSettings: childProcedure
        .input(
            z.object({
                conversationId: z.string().min(1),
                settings: confirmedSettingsSchema,
                voice: z.string().min(1),
                ambience: z.boolean(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const thread = await filmThreadOrThrow(
                ctx.db,
                ctx.child.id,
                input.conversationId,
            );
            if (!narrationVoice(input.voice)) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "That Voice is not one a Film can be read in",
                });
            }
            if (!thread.brief) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "Tell the story first: there are no settings to confirm yet",
                });
            }
            if (thread.status === "started") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "This Film is already being made",
                });
            }
            await saveThread(ctx.db, thread.id, {
                brief: { ...thread.brief, settings: input.settings },
                voice: input.voice,
                ambience: input.ambience,
                settingsConfirmed: true,
            });
            return { settingsConfirmed: true };
        }),

    /**
     * Makes the Film. Refuses until the settings and the Voice have been
     * confirmed, freezes the Blueprint — Voice and Ambience included — and
     * the Brief on the Story, closes the thread, and publishes
     * `film/generate`. The returned `jobId` is the Story id: progress is
     * published under it.
     *
     * A failed Film Story may be generated again from the same Blueprint;
     * a refused one may not, for the Book's reason: a safety gate gives the
     * same answer to the same Story. A routed thread never arrives here —
     * Crisis Routing closes it — and is refused if it somehow does.
     */
    generate: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const existing = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            if (existing.status !== "draft" && existing.status !== "failed") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: `A Film in "${existing.status}" cannot start generating`,
                });
            }
            if (existing.failureCode === "refused") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This Film was stopped by a safety check, so it cannot be carried on",
                });
            }
            if (await retryOf(ctx.db, existing.id)) {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This Film has already been tried again: carry on with that one",
                });
            }
            const thread = await threadOfFilmStory(ctx.db, existing.id);
            if (thread.status === "routed") {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "This conversation was closed and routed to resources: no Film can be made from it",
                });
            }
            if (!thread.settingsConfirmed) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "A Film is made blind: confirm its settings and Voice on the Blueprint first",
                });
            }
            const { blueprint } = await renderFilmBlueprint(
                ctx.db,
                ctx.child,
                thread,
                existing,
            );
            // Against the Story's PINNED version, as the Book's generate is.
            await assertCharacterSheetExists(ctx.db, existing.profileVersionId);

            const brief = {
                ...thread.brief!,
                settings: blueprint.settings,
            };
            const [updated] = await ctx.db
                .update(story)
                .set({
                    status: "generating",
                    failureReason: null,
                    failureCode: null,
                    brief,
                    situationText: situationFrom(thread.transcript) || null,
                    scenarioId: blueprint.template?.id ?? null,
                    blueprint: blueprint as StoryBlueprint,
                })
                .where(eq(story.id, existing.id))
                .returning();
            // The thread now has a Film at the end of it, and is closed to
            // further turns.
            await saveThread(ctx.db, thread.id, { status: "started", brief });

            // The tier is read here, where there is a session, and frozen
            // onto the event (ADR 0004): a free-tier Film is stamped on every
            // frame, exactly as a free-tier Book is on every page.
            const watermark = (await resolveTier(ctx)) === "free";
            const result = await ctx.jobs.publish(
                "film/generate",
                { storyId: existing.id, watermark },
                {
                    requestId: ctx.requestId,
                    idempotencyKey: `film-generate-${existing.id}-${
                        updated?.updatedAt.getTime() ?? 0
                    }`,
                },
            );
            return { jobId: existing.id, published: result.published };
        }),

    /**
     * Where a Film is: its Story's status, the progress channel it reports
     * on (the Story id), why it failed if it did, and the Film once made.
     */
    get: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const existing = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            const [made] = await ctx.db
                .select({ id: film.id })
                .from(film)
                .where(eq(film.storyId, existing.id))
                .limit(1);
            return {
                id: existing.id,
                status: existing.status,
                /** The progress channel's job id (F7). */
                jobId: existing.id,
                title: existing.title,
                kind: existing.kind,
                blueprint: existing.blueprint as FilmBlueprint | null,
                failureReason: existing.failureReason,
                failureCode: existing.failureCode,
                /** The made Film, once the render has stored it (FM6). */
                filmId: made?.id ?? null,
            };
        }),

    /**
     * Try again after a failed Film (ADR 0013): a NEW Film Story cloned
     * from the failed one's frozen Blueprint and Brief — the same plan, the
     * same Voice, the same pinned Profile Version — generated afresh under
     * its own progress channel. The failed Story stays in the record,
     * linked from the new one, and never reaches the Library. Nothing is
     * charged: this Film door predates Credits and stays free until SM17
     * replaces it.
     *
     * Asking twice returns the same new Story rather than making a second.
     * A refused Film is not tried again, for `generate`'s reason: a safety
     * gate gives the same answer to the same plan.
     */
    retry: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const failed = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            if (failed.status !== "failed") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: `Only a Film that did not come out can be tried again; this one is "${failed.status}"`,
                });
            }
            if (failed.failureCode === "refused") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This Film was stopped by a safety check, so it cannot be carried on",
                });
            }
            if (!failed.blueprint || !failed.brief) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "This Film never had a confirmed plan to make again: confirm it on the Blueprint",
                });
            }
            const kind = failed.kind ?? "short";
            await assertKindAllowed(ctx, kind);
            await assertCharacterSheetExists(ctx.db, failed.profileVersionId);

            const [thread] = await ctx.db
                .select()
                .from(storyConversation)
                .where(
                    and(
                        eq(storyConversation.storyId, failed.id),
                        eq(storyConversation.form, "film"),
                    ),
                )
                .limit(1);

            // Already tried again: hand back that attempt, not a second.
            const earlier = await retryOf(ctx.db, failed.id);
            if (earlier) {
                return { ...earlier, jobId: earlier.storyId, published: false };
            }

            const [created] = await ctx.db
                .insert(story)
                .values({
                    childId: failed.childId,
                    profileVersionId: failed.profileVersionId,
                    skeletonVersionId: failed.skeletonVersionId,
                    scenarioId: failed.scenarioId,
                    form: "film",
                    kind,
                    status: "generating",
                    intakeAnswers: failed.intakeAnswers,
                    brief: failed.brief,
                    situationText: failed.situationText,
                    mapping: failed.mapping,
                    blueprint: failed.blueprint,
                    retryOfStoryId: failed.id,
                })
                .onConflictDoNothing({ target: story.retryOfStoryId })
                .returning();
            if (!created) {
                // A second "Try again" landed between the read and the
                // insert; the first one's Story is the answer.
                const winner = await retryOf(ctx.db, failed.id);
                if (!winner) {
                    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
                }
                return { ...winner, jobId: winner.storyId, published: false };
            }

            // The Conversation now has this attempt at the end of it, so the
            // Film's page and the thread agree on which Story is current.
            if (thread) {
                await saveThread(ctx.db, thread.id, { storyId: created.id });
            }

            // The tier is read now, where there is a session (ADR 0004): a
            // free-tier Film is stamped, a paid one is clean.
            const watermark = (await resolveTier(ctx)) === "free";
            const result = await ctx.jobs.publish(
                "film/generate",
                { storyId: created.id, watermark },
                {
                    requestId: ctx.requestId,
                    idempotencyKey: `film-generate-${created.id}-retry`,
                },
            );
            return {
                storyId: created.id,
                jobId: created.id,
                conversationId: thread?.id ?? null,
                published: result.published,
            };
        }),

    /** A made Film by its id, for its page and the player. */
    getFilm: childProcedure
        .input(z.object({ filmId: z.string().min(1) }))
        .query(async ({ ctx, input }) =>
            madeFilmView(await filmOrThrow(ctx.db, input.filmId, ctx.child.id)),
        ),

    /**
     * A short-lived link to the Film's mp4, for the player and the download
     * button: the same lifetime as an Edition's, so a link sent on from a
     * phone stops working rather than living forever (spec 34).
     */
    signedUrl: childProcedure
        .input(z.object({ filmId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const row = await filmOrThrow(ctx.db, input.filmId, ctx.child.id);
            return {
                ...(await signFilm(ctx.storage, row)),
                fileName: downloadFileName(row.content.title, "mp4"),
            };
        }),
});
