import { NARRATION_VOICES, narrationVoice } from "@bramble/ai/voices";
import type { Database } from "@bramble/db";
import { profileVersion } from "@bramble/db/schema/child";
import { storyConversation } from "@bramble/db/schema/conversation";
import { film, type GeneratedFilmContent } from "@bramble/db/schema/film";
import { page, story, type StoryBlueprint } from "@bramble/db/schema/story";
import type { Storage, StorageKey } from "@bramble/storage";
import {
    buildBlueprint,
    formatSchema,
    lightSchema,
    moodSchema,
    motionNoteRejection,
    resolveStorySettings,
    seasonSchema,
    settingSchema,
    situationFrom,
    skeletonKindSchema,
    storedStoryline,
    type Blueprint,
} from "@bramble/story";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { engineProfileFrom } from "../composer";
import type { Context } from "../context";
import { quote, spend, spendCountOn, type Alongside } from "../credits";
import { filmPrice, priceOf, type Product } from "../credits/prices";
import { widenSensitivities } from "../household";
import { illustratePage } from "../jobs/illustrateStory";
import {
    saveThread,
    threadOrThrow,
    type ConversationRow,
} from "../conversation";
import { childProcedure } from "../procedures/child";
import { router } from "../index";
import { storedLock } from "../storyline";
import { RETRY_BUDGETS, resolveTier } from "../tier";
import { COVER_SECONDS } from "@bramble/film";

import { downloadFileName, EDITION_URL_TTL_SECONDS } from "./edition";
import {
    acceptStoredArc,
    assertCharacterSheetExists,
    currentProfileOrThrow,
    getStoryOrThrow,
    templateOf,
} from "./story";

/**
 * The Film surface (ADR 0014): one Conversation, forked at the Blueprint.
 *
 * A Film is made from the same Profile, Character Sheet, Brief and Arc as a
 * Book, by the same Conversation (ADR 0010) and, from `story.plan`, the same
 * composer. The Guardian talks through the Story router's converse
 * procedures, reads the plan, and chooses Film on the Blueprint. What this
 * router owns is what happens from there:
 *
 * - `start` forks the thread into a Film and makes its draft Story; the
 *   Blueprint shows every Story Setting plus the Voice and the Ambience
 *   switch as explicit choices, and the whole price with its split;
 *   `confirmSettings` records them.
 * - `generate` charges the Storyboard part of the price, freezes the
 *   Blueprint and draws: one Shot per Beat, each a still, its words and a
 *   Motion Note. The Story then waits at Storyboard (SM17).
 * - At the Storyboard the Guardian sees every Shot, redraws a still within
 *   the illustration retry budget and edits a Motion Note, for free (SM18).
 * - `animate` charges the rest and animates; the Story waits at review,
 *   where the Guardian watches the cut and `accept`s it into the Library
 *   (SM19).
 *
 * A made Film is a `film` row that never changes: `getFilm` reads it and
 * `signedUrl` serves its mp4 by short-lived link, as an Edition is served
 * (FM7). Camera-Move Films made before SM17 are read the same way.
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
        /** How it moves: generated motion, or a Camera Move from before SM17. */
        motion: row.motion,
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

/** Where a Story's still is read from, for as long as a screen shows it. */
const STILL_URL_TTL_SECONDS = 3600;

/** What a procedure that charges needs of its context. */
type ChargingContext = Pick<Context, "db" | "jobs" | "requestId"> & {
    session: { user: { id: string } };
};

/**
 * Charges one part of a Film's price in the same transaction as the
 * Story's move into the work it pays for — both or neither — then publishes
 * that work. Without the Credits it is refused before anything is touched,
 * with the price, the balance and the shortfall. Keyed by the Story and the
 * attempt, so a double-click is one charge, and trying again after a
 * refund is another.
 */
async function chargeAndPublish(
    ctx: ChargingContext,
    input: {
        storyId: string;
        product: Product;
        /** The Story's move, committed with the charge. */
        move: Alongside;
        event: "film/generate" | "film/animate";
    },
): Promise<{ published: boolean }> {
    const attempt =
        (await spendCountOn(ctx.db, input.storyId, input.product)) + 1;
    await spend(
        ctx.db,
        {
            holderId: ctx.session.user.id,
            product: input.product,
            credits: priceOf(input.product),
            subjectId: input.storyId,
            key: `${input.product}:${input.storyId}:${attempt}`,
        },
        [input.move],
    );
    return ctx.jobs.publish(
        input.event,
        { storyId: input.storyId },
        {
            requestId: ctx.requestId,
            idempotencyKey: `${input.event}-${input.storyId}-${attempt}`,
        },
    );
}

/** The Story's move into drawing, with whatever is frozen on the way. */
function drawing(
    db: Database,
    storyId: string,
    freeze: Partial<typeof story.$inferInsert> = {},
) {
    return db
        .update(story)
        .set({
            ...freeze,
            status: "generating",
            failureReason: null,
            failureCode: null,
        })
        .where(eq(story.id, storyId));
}

/** Refuses a Storyboard change once the Story has left the Storyboard. */
function assertAtStoryboard(row: { status: string }, what: string): void {
    if (row.status !== "storyboard") {
        throw new TRPCError({
            code: "CONFLICT",
            message: `${what} only while the Film waits at its Storyboard`,
        });
    }
}

/** One Shot of a Film Story, or NOT_FOUND. */
async function shotOrThrow(db: Database, storyId: string, shotNumber: number) {
    const [row] = await db
        .select()
        .from(page)
        .where(and(eq(page.storyId, storyId), eq(page.pageNumber, shotNumber)))
        .limit(1);
    if (!row) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Shot not found" });
    }
    return row;
}

/**
 * Forgets a Shot's clip, so the next Animate makes it again from the still
 * and Motion Note it now has. Its Narration stands: the words have not
 * changed.
 */
const forgetClip = sql`coalesce(${page.filmContent}, '{}'::jsonb) - 'clipKey'`;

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
     * Either kind may be forked: a Film is gated by its price, which the
     * Blueprint shows and `generate` charges (SM17).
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
     * one until chosen), the Ambience switch (on until turned off), whether
     * the Guardian has confirmed the lot, and the whole price with its
     * split (SM17). Free, like the Book's: no model is called. The plan
     * comes from `story.plan`, which is shared.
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
            const price = filmPrice(existing.kind ?? "short");
            return {
                blueprint,
                settingsConfirmed: thread.settingsConfirmed,
                /** The readers on offer, for the picker. */
                voices: NARRATION_VOICES,
                /**
                 * What the Film costs: the Storyboard part, charged when it
                 * is drawn, against the balance; the Animate part, charged
                 * when the Guardian presses Animate; and the two together.
                 */
                cost: {
                    storyboard: await quote(
                        ctx.db,
                        ctx.session.user.id,
                        price.storyboard,
                    ),
                    animate: priceOf(price.animate),
                    total: price.total,
                },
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
     * Draws the Film's Storyboard (SM17). Refuses until the settings and the
     * Voice have been confirmed; then charges the Storyboard part of the
     * price in the same transaction as freezing the Blueprint — Voice and
     * Ambience included — and the Brief on the Story and moving it into
     * drawing, closes the thread, and publishes `film/generate`. Without
     * the Credits nothing moves. The returned `jobId` is the Story id:
     * progress is published under it.
     *
     * A failed Film Story may be drawn again from the same Blueprint, and
     * is charged again (its first charge was refunded); a refused one may
     * not, for the Book's reason: a safety gate gives the same answer to the
     * same Story. A routed thread never arrives here — Crisis Routing closes
     * it — and is refused if it somehow does.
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
                    message: `A Film in "${existing.status}" cannot start drawing`,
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
                        "Confirm the Film's settings and Voice on the Blueprint first",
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
            const result = await chargeAndPublish(ctx, {
                storyId: existing.id,
                product: filmPrice(existing.kind ?? "short").storyboard,
                move: drawing(ctx.db, existing.id, {
                    brief,
                    situationText: situationFrom(thread.transcript) || null,
                    scenarioId: blueprint.template?.id ?? null,
                    blueprint: blueprint as StoryBlueprint,
                }),
                event: "film/generate",
            });
            // The thread now has a Film at the end of it, and is closed to
            // further turns.
            await saveThread(ctx.db, thread.id, { status: "started", brief });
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
     * same Voice, the same pinned Profile Version — drawn afresh under its
     * own progress channel and charged the Storyboard part as any Film is
     * (the failed one's charge was refunded). The failed Story stays in the
     * record, linked from the new one, and never reaches the Library.
     *
     * Asking twice returns the same new Story rather than making a second;
     * one left a draft by a refused charge is charged and drawn now. A
     * refused Film is not tried again, for `generate`'s reason: a safety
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

            await ctx.db
                .insert(story)
                .values({
                    childId: failed.childId,
                    profileVersionId: failed.profileVersionId,
                    skeletonVersionId: failed.skeletonVersionId,
                    scenarioId: failed.scenarioId,
                    form: "film",
                    kind,
                    status: "draft",
                    intakeAnswers: failed.intakeAnswers,
                    brief: failed.brief,
                    situationText: failed.situationText,
                    mapping: failed.mapping,
                    blueprint: failed.blueprint,
                    retryOfStoryId: failed.id,
                })
                // A second "Try again" finds the first one's Story.
                .onConflictDoNothing({ target: story.retryOfStoryId });
            const again = await retryOf(ctx.db, failed.id);
            const [created] = again
                ? await ctx.db
                      .select()
                      .from(story)
                      .where(eq(story.id, again.storyId))
                : [];
            if (!created) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            if (created.status !== "draft") {
                return {
                    storyId: created.id,
                    jobId: created.id,
                    conversationId: again!.conversationId ?? thread?.id ?? null,
                    published: false,
                };
            }

            const result = await chargeAndPublish(ctx, {
                storyId: created.id,
                product: filmPrice(kind).storyboard,
                move: drawing(ctx.db, created.id),
                event: "film/generate",
            });
            // The Conversation now has this attempt at the end of it, so the
            // Film's page and the thread agree on which Story is current.
            if (thread) {
                await saveThread(ctx.db, thread.id, { storyId: created.id });
            }
            return {
                storyId: created.id,
                jobId: created.id,
                conversationId: thread?.id ?? null,
                published: result.published,
            };
        }),

    /**
     * The Storyboard (SM17, SM18): every Shot in order with its still (by
     * short-lived link), its words and its Motion Note; how many redraws
     * the illustration retry budget has left; and what Animate will cost
     * against the balance. Leaving and coming back shows the same thing.
     */
    storyboard: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const existing = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            const rows = await ctx.db
                .select()
                .from(page)
                .where(eq(page.storyId, existing.id))
                .orderBy(asc(page.pageNumber));
            const budget = RETRY_BUDGETS[await resolveTier(ctx)];
            return {
                status: existing.status,
                title: existing.title,
                /** The Format the stills were drawn at. */
                format: resolveStorySettings(existing.blueprint?.settings)
                    .format,
                shots: await Promise.all(
                    rows.map(async (row) => ({
                        shotNumber: row.pageNumber,
                        text: row.text,
                        motionNote: row.motionNote,
                        stillUrl: row.artKey
                            ? await ctx.storage.signedUrl(
                                  "private",
                                  row.artKey as StorageKey,
                                  STILL_URL_TTL_SECONDS,
                              )
                            : null,
                    })),
                ),
                redraws: {
                    used: existing.illustrationRetryCount,
                    remaining: Math.max(
                        0,
                        budget - existing.illustrationRetryCount,
                    ),
                },
                /** Animate's price, the balance, and any shortfall. */
                animate: await quote(
                    ctx.db,
                    ctx.session.user.id,
                    filmPrice(existing.kind ?? "short").animate,
                ),
            };
        }),

    /**
     * Redraws one Shot's still at the Storyboard (SM18): the same
     * illustrator call a Book Page's redraw makes, within the same
     * illustration retry budget and refused beyond it with the same words.
     * Free. The Shot's clip, if an earlier Animate made one, is forgotten,
     * so the next Animate moves the new still.
     */
    redrawStill: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                shotNumber: z.number().int().min(1),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertAtStoryboard(existing, "A still can be redrawn");
            if (
                existing.illustrationRetryCount >=
                RETRY_BUDGETS[await resolveTier(ctx)]
            ) {
                throw new TRPCError({
                    code: "TOO_MANY_REQUESTS",
                    message:
                        "This Story has used its illustration retry budget",
                });
            }
            const shot = await shotOrThrow(
                ctx.db,
                existing.id,
                input.shotNumber,
            );

            // Counted first, as a Page's redraw is: the attempt is the
            // Guardian's dissatisfaction, whether or not the call lands.
            const attempt = existing.illustrationRetryCount + 1;
            await ctx.db
                .update(story)
                .set({ illustrationRetryCount: attempt })
                .where(eq(story.id, existing.id));

            const { artKey } = await illustratePage(
                { db: ctx.db, ai: ctx.ai, storage: ctx.storage },
                {
                    storyId: existing.id,
                    pageNumber: input.shotNumber,
                    attempt,
                },
                { requestId: ctx.requestId },
            );
            await ctx.db
                .update(page)
                .set({ filmContent: forgetClip })
                .where(eq(page.id, shot.id));

            return {
                stillUrl: await ctx.storage.signedUrl(
                    "private",
                    artKey,
                    STILL_URL_TTL_SECONDS,
                ),
                redrawsUsed: attempt,
            };
        }),

    /**
     * Rewrites one Shot's Motion Note at the Storyboard (SM18), for free.
     * Checked on the way in exactly as an Arc line is — capped, the Child's
     * Sensitivities, Crisis Routing — and refused with the reason when it
     * fails, the previous note standing. The Shot's clip, if any, is
     * forgotten, so the next Animate follows the new note.
     */
    editMotionNote: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                shotNumber: z.number().int().min(1),
                motionNote: z.string().max(2000),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertAtStoryboard(existing, "A Motion Note can be changed");
            const shot = await shotOrThrow(
                ctx.db,
                existing.id,
                input.shotNumber,
            );
            const [pinned] = await ctx.db
                .select({
                    name: profileVersion.name,
                    sensitivities: profileVersion.sensitivities,
                })
                .from(profileVersion)
                .where(eq(profileVersion.id, existing.profileVersionId));
            if (!pinned) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            const sensitivities = await widenSensitivities(
                ctx.db,
                ctx.child.id,
                pinned.sensitivities,
            );
            const motionNote = input.motionNote.trim();
            const rejected = motionNoteRejection(motionNote, sensitivities);
            if (rejected) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message:
                        rejected.reason === "crisis"
                            ? "This was routed to resources, not a Story"
                            : rejected.reason === "sensitive"
                              ? `That mentions something on ${pinned.name}'s list of things to avoid, so the Motion Note was not changed`
                              : rejected.reason === "too-long"
                                ? "That is too long for a Motion Note: say one small thing that moves"
                                : "That cannot be used as a Motion Note, so it was not changed",
                });
            }
            await ctx.db
                .update(page)
                .set({ motionNote, filmContent: forgetClip })
                .where(eq(page.id, shot.id));
            return { shotNumber: input.shotNumber, motionNote };
        }),

    /**
     * Animate (SM19): charges the rest of the Film's price in the same
     * transaction as the Story's move into animating, or is refused before
     * any work with the price, the balance and the shortfall — a Film is
     * never animated unpaid — and publishes `film/animate`. Progress is
     * published under the Story id.
     */
    animate: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const existing = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertAtStoryboard(existing, "A Film can be animated");
            const result = await chargeAndPublish(ctx, {
                storyId: existing.id,
                product: filmPrice(existing.kind ?? "short").animate,
                move: ctx.db
                    .update(story)
                    .set({ status: "animating" })
                    .where(eq(story.id, existing.id)),
                event: "film/animate",
            });
            return { jobId: existing.id, published: result.published };
        }),

    /**
     * The cut waiting at review (SM19), by short-lived link, so the
     * Guardian watches it before it counts as done.
     */
    review: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const existing = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            const cut = existing.filmContent?.cut;
            if (existing.status !== "film_review" || !cut) {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "This Film is not waiting to be watched",
                });
            }
            return {
                ...(await signFilm(ctx.storage, cut)),
                durationSeconds: cut.durationSeconds,
            };
        }),

    /**
     * Accepts the Film the Guardian watched (SM19): it is frozen into a
     * `film` row, marked as generated motion and never watermarked, and the
     * Story is finished — both in one transaction. Only now does it reach
     * the Library, and nothing changes it afterwards. Accepting twice is
     * the same Film.
     */
    accept: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const existing = await filmStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            const cut = existing.filmContent;
            if (existing.status === "film_review" && cut) {
                const shots = await ctx.db
                    .select()
                    .from(page)
                    .where(eq(page.storyId, existing.id))
                    .orderBy(asc(page.pageNumber));
                const content: GeneratedFilmContent = {
                    title: existing.title,
                    cover: {
                        frameKey: cut.coverFrameKey,
                        seconds: COVER_SECONDS,
                    },
                    shots: shots.map((shot) => ({
                        shotNumber: shot.pageNumber,
                        text: shot.text,
                        stillKey: shot.artKey ?? "",
                        motionNote: shot.motionNote ?? "",
                        clipKey: shot.filmContent?.clipKey ?? "",
                        narrationKey: shot.filmContent?.narrationKey ?? "",
                        seconds: shot.filmContent?.clipSeconds ?? 0,
                    })),
                };
                const settings = resolveStorySettings(
                    existing.blueprint?.settings,
                );
                await ctx.db.batch([
                    ctx.db
                        .insert(film)
                        .values({
                            childId: existing.childId,
                            storyId: existing.id,
                            profileVersionId: existing.profileVersionId,
                            content,
                            format: settings.format,
                            voice: existing.blueprint?.voice ?? DEFAULT_VOICE,
                            mood: settings.mood,
                            ambience: existing.blueprint?.ambience !== false,
                            durationSeconds: cut.cut.durationSeconds,
                            storageKey: cut.cut.storageKey,
                            watermark: false,
                            motion: "generated",
                        })
                        .onConflictDoNothing({ target: film.storyId }),
                    ctx.db
                        .update(story)
                        .set({ status: "film_ready" })
                        .where(eq(story.id, existing.id)),
                ]);
            } else if (existing.status !== "film_ready") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "Only a Film waiting at review can be accepted",
                });
            }
            const [made] = await ctx.db
                .select({ id: film.id })
                .from(film)
                .where(eq(film.storyId, existing.id))
                .limit(1);
            if (!made) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            return { filmId: made.id };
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
