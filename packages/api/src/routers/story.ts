import type { Database } from "@bramble/db";
import { book, type BookContent } from "@bramble/db/schema/book";
import { characterSheet } from "@bramble/db/schema/character-sheet";
import { storyConversation } from "@bramble/db/schema/conversation";
import { profileVersion } from "@bramble/db/schema/child";
import type { StorageKey } from "@bramble/storage";
import {
    page,
    scenario,
    story,
    STORY_FORMS,
    type StoryForm,
    type StoryStatus,
} from "@bramble/db/schema/story";
import {
    textPlacementSchema,
    acceptArc,
    acceptEditActions,
    ARC_BEAT_COUNTS,
    arcFromBlueprint,
    arcSteers,
    briefIsUsable,
    buildBlueprint,
    buildPagePlan,
    castFromProfile,
    composePrompt,
    composedArcSchema,
    composerOutputSchemaFor,
    composeSystem,
    EDIT_SYSTEM,
    editPrompt,
    editSchema,
    editVerdictSchema,
    EngineError,
    parentLetterSchema,
    resolveStorySettings,
    revisionSchema,
    sensitiveScenarioNotice,
    situationFrom,
    situationSchema,
    skeletonFromArc,
    skeletonKindSchema,
    storyBriefSchema,
    storedStoryline,
    storylineEditSchema,
    storylineInputSchema,
    acceptStoryline,
    detectCrisis,
    lineRejection,
    plainStoryline,
    PREMISE_MAX_LENGTH,
    SHAPES,
    HARD_FEELING,
    parseShapeId,
    SHAPE_IDS,
    type BlueprintTemplate,
    type EditVerdict,
    type EngineProfile,
    type StoryBrief,
} from "@bramble/story";
import { AiParseError } from "@bramble/ai";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import {
    converseOnce,
    converseTurn,
    listThreads,
    openThread,
    saveThread,
    threadOrThrow,
} from "../conversation";
import { recordGenerationEvent } from "../generation-events";
import { widenSensitivities } from "../household";
import { illustratePage } from "../jobs/illustrateStory";
import { NoPlanError, rebuildPagePlan } from "../jobs/plan";
import { writePageText } from "../jobs/writePage";
import { GuardianFacingError } from "../failure";
import { preGenerationGate } from "../safety";
import {
    assertStorylineConfirmable,
    decideLock,
    storedLock,
} from "../storyline";
import { childProcedure } from "../procedures/child";
import { RETRY_BUDGETS, resolveTier } from "../tier";
import { router } from "../index";

/**
 * The Story surface (S4). Access is the Guardianship lookup in
 * `childProcedure` (ADR 0001); every Story read or write is scoped to
 * `ctx.child`. A Story pins `skeleton_version_id` and `profile_version_id`
 * at creation (ADR 0002): a later Profile edit never alters it.
 */

/** How long a Guardian's read of a Page's art or the Cover stays valid. */
const ART_URL_TTL_SECONDS = 3600;

/**
 * Guards every edit or regeneration (S10, ADR 0002): a Story mid-generation
 * would race the job, and a finalised Story is a Book, which never changes.
 */
function assertEditable(status: StoryStatus): void {
    if (status === "generating") {
        throw new TRPCError({
            code: "CONFLICT",
            message: "The Story is still generating",
        });
    }
    if (status === "finalised") {
        throw new TRPCError({
            code: "CONFLICT",
            message: "This Story is finalised: a Book never changes",
        });
    }
}

/**
 * The Book flow stops at a Film (ADR 0013): a Film is made blind, so there
 * is no Preview, no edit, no regenerate, no Revision and no Finalise for it.
 * `story.get` is the one read that still returns it. Checked before status,
 * so the reason a Guardian sees is the Form, never the stage.
 */
function assertBookForm(row: { form: StoryForm }): void {
    if (row.form === "film") {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
                "This is a Film: it is made from its Blueprint and cannot be previewed, edited or finalised as a Book",
        });
    }
}

export async function getStoryOrThrow(
    db: Database,
    storyId: string,
    childId: string,
) {
    const [row] = await db
        .select()
        .from(story)
        .where(and(eq(story.id, storyId), eq(story.childId, childId)))
        .limit(1);
    if (!row) {
        // NOT_FOUND, never FORBIDDEN: confirming existence is itself a leak.
        throw new TRPCError({ code: "NOT_FOUND", message: "Story not found" });
    }
    return row;
}

/**
 * The Character Sheet is the Hero's likeness anchor, and every Page's art is
 * drawn from it (F3). It is minted per Profile Version, so a Profile edit
 * leaves the new version without one until it is generated again.
 *
 * Illustration cannot proceed without it, and the job's failure there is
 * non-retriable and arrives only after the whole text pass has been paid
 * for. So the check is made here, at the surface, where it is still a
 * Guardian-fixable precondition rather than a dead Story.
 */
export async function assertCharacterSheetExists(
    db: Database,
    profileVersionId: string,
): Promise<void> {
    const [sheet] = await db
        .select({ id: characterSheet.id })
        .from(characterSheet)
        .where(eq(characterSheet.profileVersionId, profileVersionId))
        .limit(1);
    if (!sheet) {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
                "This character has no Character Sheet yet, so their stories cannot be drawn",
        });
    }
}

type ScenarioRow = typeof scenario.$inferSelect;
type ProfileVersionRow = typeof profileVersion.$inferSelect;

/** The slice of a Profile Version the engine and the Blueprint read. */
export function engineProfileFrom(profile: ProfileVersionRow): EngineProfile {
    return {
        name: profile.name,
        pronouns: profile.pronouns,
        ageBand: profile.ageBand,
        readingLevel: profile.readingLevel,
        familyStructure: profile.familyStructure,
        worldDetails: profile.worldDetails,
        lexicon: profile.lexicon,
    } as EngineProfile;
}

/**
 * The Child's current Profile Version, which a new Story pins.
 *
 * The row comes back with its Sensitivities already widened by the
 * household's standing avoid lists (ADR 0011), because every caller here
 * hands `profile.sensitivities` to a safety gate or to the Blueprint, and a
 * caller that remembered to widen and a caller that forgot would be two
 * different safety policies. The rest of the row is the stored Version,
 * untouched.
 */
export async function currentProfileOrThrow(
    db: Database,
    childRow: { id: string; currentProfileVersionId: string | null },
): Promise<ProfileVersionRow> {
    if (!childRow.currentProfileVersionId) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    }
    const [profile] = await db
        .select()
        .from(profileVersion)
        .where(eq(profileVersion.id, childRow.currentProfileVersionId))
        .limit(1);
    if (!profile) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    }
    return {
        ...profile,
        sensitivities: await widenSensitivities(
            db,
            childRow.id,
            profile.sensitivities,
        ),
    };
}

/**
 * The plan a thread last had rendered, read back.
 *
 * It is stored as the Arc that was *shown*, so it has already passed every
 * check once — but it is still a jsonb column, and a column is not a
 * promise. It is re-accepted here, and an Arc that no longer parses is
 * simply no Arc: the Blueprint writes a fresh one, which costs a model call
 * and never shows a Guardian something unchecked.
 */
/** What the composer handed back, as far as it can be trusted to have shape. */
type ProposedComposition = {
    shape?: unknown;
    premise?: unknown;
    takeaway?: unknown;
    title?: unknown;
    beats?: readonly unknown[];
};

/**
 * The Shape a refused composition named, if it named one: the contract
 * refused the whole answer, but which kind of story it was is still the
 * best guess at which plain arc to fall back to.
 */
function shapeNamedBy(error: unknown): string | undefined {
    if (!(error instanceof AiParseError)) return undefined;
    const raw = error.raw as { shape?: unknown } | null | undefined;
    return parseShapeId(raw?.shape) ?? undefined;
}

export function acceptStoredArc(stored: unknown) {
    if (!stored) return null;
    const parsed = composedArcSchema.safeParse(stored);
    return parsed.success ? parsed.data : null;
}

async function getScenarioOrThrow(
    db: Database,
    scenarioId: string,
): Promise<ScenarioRow> {
    const [row] = await db
        .select()
        .from(scenario)
        .where(eq(scenario.id, scenarioId))
        .limit(1);
    if (!row) {
        throw new TRPCError({ code: "NOT_FOUND" });
    }
    return row;
}

/**
 * The prompts a Template offers, from its authored Intake questions.
 *
 * Under ADR 0009 nothing is *validated* against these any more: a Guardian's
 * answer becomes a Brief note, not a typed engine variable. They survive as
 * the best record of what a given situation usually needs known, which is
 * exactly what a Template is for.
 *
 * So the labels are read one at a time rather than through
 * `intakeQuestionsSchema`. That schema asks for three to six questions,
 * which was the right rule for an Intake a Story could not start without,
 * and the wrong one for a list of suggestions: a Scenario authored with two
 * would otherwise open as a Template with no prompts at all, silently.
 */
const templatePromptSchema = z.object({ label: z.string().trim().min(1) });

function templatePrompts(scenarioRow: ScenarioRow): string[] {
    if (!Array.isArray(scenarioRow.intakeQuestions)) return [];
    return scenarioRow.intakeQuestions.flatMap((question) => {
        const parsed = templatePromptSchema.safeParse(question);
        return parsed.success ? [parsed.data.label] : [];
    });
}

/**
 * The Template a Story began from, or null. Provenance only — it prefilled
 * the Brief and nothing else — so an id naming no live Scenario is simply
 * no Template rather than an error: the Brief it produced is still the
 * Guardian's.
 */
export async function templateOf(
    db: Database,
    templateId: string | null | undefined,
): Promise<BlueprintTemplate | null> {
    if (!templateId) return null;
    const [row] = await db
        .select({
            id: scenario.id,
            slug: scenario.slug,
            title: scenario.title,
        })
        .from(scenario)
        .where(eq(scenario.id, templateId))
        .limit(1);
    return row ?? null;
}

/**
 * The thread an editing turn continues (ADR 0010, ADR 0012): the one that
 * made the Story, or — for a Story that came from no conversation, or a
 * Revision cloned without one — a fresh thread closed to the front door
 * and opened to the editor.
 */
async function editThreadFor(
    db: Database,
    existing: typeof story.$inferSelect,
): Promise<typeof storyConversation.$inferSelect> {
    const [thread] = await db
        .select()
        .from(storyConversation)
        .where(eq(storyConversation.storyId, existing.id))
        .orderBy(desc(storyConversation.updatedAt))
        .limit(1);
    if (thread) return thread;
    const opened = await openThread(db, existing.childId, {
        title: existing.title ?? existing.blueprint?.title ?? null,
        brief: existing.brief,
        scenarioId: existing.scenarioId,
        status: "started",
    });
    await saveThread(db, opened.id, { storyId: existing.id });
    return { ...opened, storyId: existing.id };
}

/**
 * The free tier is the complete Short Story (ADR 0004): no card, no tier
 * check. A FULL Book is the one-off unlock, answered by Polar — never by a
 * column of ours.
 */
export async function assertKindAllowed(
    ctx: Context,
    kind: "full" | "short",
): Promise<void> {
    if (kind !== "full") return;
    const tier = await resolveTier(ctx);
    if (tier !== "paid") {
        throw new TRPCError({
            code: "FORBIDDEN",
            message:
                "A full Book needs the one-off unlock; the free tier tells the complete short story",
        });
    }
}

export const storyRouter = router({
    /**
     * The Conversation (E17.1, revised again): the front door, and now an
     * open one.
     *
     * A Guardian says what is going on and the product asks back, one short
     * question at a time, about *their* child's week. It is no longer
     * listening for which catalogue Scenario this is, because there is no
     * longer a Scenario to land on (ADR 0009): what it keeps is a Brief —
     * a one-line summary and a handful of labelled notes, in whatever terms
     * the conversation turned out to need. The catalogue survives only as
     * Templates, which prefill a Brief rather than supply a Story.
     *
     * Stateless: the browser carries the transcript and the Brief so far,
     * and nothing is created until `start`. Both come back untrusted and are
     * re-accepted here by `briefFromVerdict`, which bounds everything.
     *
     * The gate runs on **every** Guardian turn, not just the first (17.3,
     * 18.7). That was the compensating control for opening the door to a
     * conversation, and it matters more now than it did: with no catalogue
     * narrowing what a Story can be about, this gate and the per-line checks
     * in `acceptComposed` are what stand between a Guardian's words and a
     * Child's book.
     */
    converse: childProcedure
        .input(
            z.object({
                /** The thread to continue. Absent opens a new one. */
                conversationId: z.string().min(1).nullish(),
                /** What the Guardian just said. */
                text: situationSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            return converseOnce(
                {
                    db: ctx.db,
                    ai: ctx.ai,
                    requestId: ctx.requestId,
                },
                {
                    childId: ctx.child.id,
                    conversationId: input.conversationId,
                    text: input.text,
                    profile: engineProfileFrom(profile),
                },
            );
        }),

    /**
     * The same turn, read as it is written.
     *
     * The reply is the one thing in this product a Guardian waits on with
     * nothing to look at, so it arrives a phrase at a time. Everything else
     * is identical: the same gate, the same thread, the same committed
     * outcome on the `done` event — a stream is a way of showing a turn,
     * never a second kind of turn.
     *
     * It is a *subscription*, carried over server-sent events, although it
     * writes: a streamed mutation over the batch link arrived in one piece
     * behind a buffer and left an unhandled abort behind it when it
     * closed. The subscription link is tRPC's own streaming path and ends
     * cleanly when the generator returns. Opening it is sending the turn;
     * nothing re-sends it.
     */
    converseStream: childProcedure
        .input(
            z.object({
                conversationId: z.string().min(1).nullish(),
                text: situationSchema,
            }),
        )
        .subscription(async function* ({ ctx, input }) {
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            yield* converseTurn(
                {
                    db: ctx.db,
                    ai: ctx.ai,
                    requestId: ctx.requestId,
                },
                {
                    childId: ctx.child.id,
                    conversationId: input.conversationId,
                    text: input.text,
                    profile: engineProfileFrom(profile),
                    stream: true,
                },
            );
        }),

    /**
     * This Child's threads, newest first: the way back to a telling.
     *
     * A conversation is a thing a Guardian half-finished at nine o'clock and
     * wants to pick up at ten, so it is listed by what they typed, not by a
     * label we invented for it.
     */
    conversations: childProcedure
        .input(z.object({ form: z.enum(STORY_FORMS).optional() }))
        .query(async ({ ctx, input }) => {
            const rows = await listThreads(ctx.db, ctx.child.id, input.form);
            return rows.map((row) => ({
                id: row.id,
                title: row.title,
                status: row.status,
                form: row.form,
                storyId: row.storyId,
                summary: row.brief?.summary ?? null,
                turns: row.transcript.length,
                updatedAt: row.updatedAt,
            }));
        }),

    /** One thread, whole: what the page is rebuilt from on a reload. */
    conversation: childProcedure
        .input(z.object({ conversationId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const row = await threadOrThrow(
                ctx.db,
                ctx.child.id,
                input.conversationId,
            );
            return {
                id: row.id,
                title: row.title,
                status: row.status,
                form: row.form,
                transcript: row.transcript,
                brief: row.brief,
                arc: acceptStoredArc(row.arc),
                storyline: storedStoryline(row.storyline),
                templateId: row.scenarioId,
                storyId: row.storyId,
                updatedAt: row.updatedAt,
            };
        }),

    /**
     * The Form chosen on the Blueprint, remembered on the thread so a reload
     * lands on the same choice. Only while the thread is still talking or
     * ready and has no Story: setting `film` here creates nothing, and the
     * fork (`film.start`) is the one later, irreversible step.
     */
    chooseForm: childProcedure
        .input(
            z.object({
                conversationId: z.string().min(1),
                form: z.enum(STORY_FORMS),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const thread = await threadOrThrow(
                ctx.db,
                ctx.child.id,
                input.conversationId,
            );
            if (
                thread.storyId ||
                (thread.status !== "open" && thread.status !== "ready")
            ) {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This conversation has already been made into something: its Form is fixed",
                });
            }
            await saveThread(ctx.db, thread.id, { form: input.form });
            return { form: input.form };
        }),

    /**
     * "That's enough — show me the plan."
     *
     * The budget and the agent's own `enough` are not the only two ways a
     * Conversation can end. A Guardian who has said what they came to say
     * should not have to sit through another question to get to the plan,
     * and being marched to one on the agent's say-so is the same problem
     * from the other side: the end of the talking belongs to them too.
     *
     * It ends the talking and nothing else. The Brief is whatever the turns
     * so far left on the thread — thin, if they stopped early, which makes a
     * thinner plan they then correct for free (`story.blueprint` is a query
     * with no model behind it). It writes no plan of its own: the Blueprint
     * asks for one when it has a Brief to draw it from, exactly as it does
     * when the agent ends the conversation itself.
     *
     * The Arc is cleared for the same reason reaching `ready` again does
     * (see `converseTurn`): a plan written from an older Brief is not the
     * plan for this one.
     */
    ready: childProcedure
        .input(z.object({ conversationId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const thread = await threadOrThrow(
                ctx.db,
                ctx.child.id,
                input.conversationId,
            );
            if (
                thread.storyId ||
                (thread.status !== "open" && thread.status !== "ready")
            ) {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This conversation already made a story. Start a new one to tell it again.",
                });
            }
            // Nothing understood is not a Brief to plan from, however
            // ready the Guardian feels: the agent has to have heard
            // something first.
            if (!thread.brief || !briefIsUsable(thread.brief)) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message:
                        "Tell us a little about what's going on and we'll draw up the plan.",
                });
            }
            if (thread.status !== "ready") {
                await saveThread(ctx.db, thread.id, {
                    status: "ready",
                    arc: null,
                });
            }
            return { brief: thread.brief };
        }),

    /**
     * A thread that begins from a Template rather than from talking.
     *
     * The Template supplies the Brief and nothing else (ADR 0009), so the
     * thread opens straight at `ready`: there is nothing to ask, and from
     * here it is planned, corrected and made exactly as a spoken one is.
     */
    conversationFromTemplate: childProcedure
        .input(
            z.object({
                scenarioId: z.string().min(1),
                brief: storyBriefSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const template = await templateOf(ctx.db, input.scenarioId);
            if (!template) {
                throw new TRPCError({ code: "NOT_FOUND" });
            }
            const row = await openThread(ctx.db, ctx.child.id, {
                title: template.title,
                brief: input.brief,
                scenarioId: template.id,
                status: "ready",
            });
            return { conversationId: row.id };
        }),

    /** A telling a Guardian would rather not keep. */
    deleteConversation: childProcedure
        .input(z.object({ conversationId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            await threadOrThrow(ctx.db, ctx.child.id, input.conversationId);
            await ctx.db
                .delete(storyConversation)
                .where(eq(storyConversation.id, input.conversationId));
            return { ok: true as const };
        }),

    /**
     * A Template (ADR 0009): the catalogue's second job, and now its only
     * one.
     *
     * A Scenario is no longer something a Story is *made of*. It is a
     * starting point for a Guardian who would rather not talk to anything
     * tonight: tapping one opens a Brief already filled in with what that
     * situation usually involves, and the prompts it usually needs answered.
     * They fill those in, and from there the Story is composed exactly as a
     * conversation's is — same `plan`, same `start`, same checks.
     *
     * That is the whole difference from before. The Template supplies the
     * Brief; it does not supply the book.
     */
    template: childProcedure
        .input(z.object({ scenarioId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const scenarioRow = await getScenarioOrThrow(
                ctx.db,
                input.scenarioId,
            );
            return {
                template: {
                    id: scenarioRow.id,
                    slug: scenarioRow.slug,
                    title: scenarioRow.title,
                },
                /**
                 * The Brief a Template opens with. The summary is the
                 * Scenario's own blurb and is meant to be edited: it says
                 * what this kind of week is usually about, which is a
                 * starting sentence and not this family's sentence.
                 */
                brief: {
                    summary: scenarioRow.blurb,
                    notes: [],
                } satisfies StoryBrief,
                /**
                 * What this situation usually needs known, as plain prompts.
                 * A Guardian's answer becomes a Brief note under the same
                 * label — which is why these are the authored Intake
                 * questions' labels and nothing more: the typed answer
                 * machinery around them had no job left once the Story stopped
                 * being rendered from a Scenario's Skeleton.
                 */
                prompts: templatePrompts(scenarioRow),
                safety: sensitiveScenarioNotice(scenarioRow),
            };
        }),

    /**
     * Re-rendering a Blueprint (E17.5), for free.
     *
     * A Guardian corrects the Brief, or a line of the plan, or a family word,
     * and reads the result again. No model is called here, so correcting
     * costs nothing and spends no Credit (17.6). Only asking the agent to
     * think again goes to `plan`.
     *
     * The Arc and the Storyline that come in have crossed a browser, so
     * every line is re-checked against this Child's Sensitivities by
     * `buildBlueprint`, the same way it will be again at `start`. The
     * heavy-topic lock is read from the thread, never from the request.
     */
    blueprint: childProcedure
        .input(
            z.object({
                kind: skeletonKindSchema,
                brief: storyBriefSchema,
                arc: composedArcSchema,
                templateId: z.string().min(1).nullish(),
                /** The thread whose plan this is: where the lock is kept. */
                conversationId: z.string().min(1).nullish(),
                storyline: storylineInputSchema.optional(),
            }),
        )
        .query(async ({ ctx, input }) => {
            await assertKindAllowed(ctx, input.kind);
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            const template = await templateOf(ctx.db, input.templateId);
            const thread = input.conversationId
                ? await threadOrThrow(
                      ctx.db,
                      ctx.child.id,
                      input.conversationId,
                  )
                : null;
            return {
                blueprint: buildBlueprint({
                    kind: input.kind,
                    brief: input.brief,
                    profile: engineProfileFrom(profile),
                    arc: input.arc,
                    sensitivities: profile.sensitivities,
                    template,
                    storyline:
                        input.storyline ??
                        storedStoryline(thread?.storyline) ??
                        undefined,
                    locked: storedLock(thread),
                }),
            };
        }),

    /**
     * Editing the Storyline on the Blueprint (SM5): the premise and the
     * Takeaway, inline, for free.
     *
     * A text operation only — no model is called, nothing is generated and
     * no Credit moves. Both fields meet the gate an Arc line meets, on the
     * way in:
     *
     *   - a line that trips Crisis Routing is refused, as a Guardian's
     *     correction that trips it is, and the Storyline is not changed;
     *   - a premise that fails any other check is refused with the reason,
     *     and the previous premise stands;
     *   - a Takeaway that fails is replaced by the Shape's plain one, and
     *     the Guardian is shown what was kept.
     *
     * A locked Story carries no Takeaway, so setting one is refused; its
     * premise is still the Guardian's to edit. The result is written to the
     * thread, which is what both Blueprints read and what `start` and
     * `film.generate` freeze; the checks run again there.
     */
    editStoryline: childProcedure
        .input(
            z.object({
                conversationId: z.string().min(1),
                edit: storylineEditSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const thread = await threadOrThrow(
                ctx.db,
                ctx.child.id,
                input.conversationId,
            );
            if (
                thread.storyId ||
                thread.status === "started" ||
                thread.status === "routed"
            ) {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This plan has already been made into a story, so it cannot be changed",
                });
            }
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            const current =
                storedStoryline(thread.storyline) ??
                plainStoryline(profile.name, storedLock(thread));

            const { premise, takeaway } = input.edit;
            for (const line of [premise, takeaway]) {
                if (line !== undefined && detectCrisis(line).crisis) {
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: "This was routed to resources, not a Story",
                    });
                }
            }
            if (takeaway !== undefined) {
                assertStorylineConfirmable(
                    { ...current, takeaway },
                    current.locked,
                );
                if (!SHAPES[current.shape].carriesTakeaway) {
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message:
                            "A story about a hard feeling carries no takeaway",
                    });
                }
            }
            if (premise !== undefined) {
                const failed = lineRejection(premise, {
                    maxLength: PREMISE_MAX_LENGTH,
                    sensitivities: profile.sensitivities,
                });
                if (failed) {
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message:
                            failed.reason === "sensitive"
                                ? `That mentions something on ${profile.name}'s list of things to avoid, so the premise was not changed`
                                : "That cannot be used as a premise, so it was not changed",
                    });
                }
            }

            const { storyline } = acceptStoryline({
                proposed: {
                    shape: current.shape,
                    premise: premise ?? current.premise,
                    takeaway: takeaway ?? current.takeaway,
                },
                locked: current.locked,
                sensitivities: profile.sensitivities,
                childName: profile.name,
            });
            await saveThread(ctx.db, thread.id, { storyline });
            return {
                storyline,
                /** The Takeaway asked for was replaced by the plain one. */
                takeawayReplaced:
                    takeaway !== undefined && storyline.takeaway !== takeaway,
            };
        }),

    /**
     * Composing the Blueprint (E17.5, revised; ADR 0009): the agentic half
     * of the front door.
     *
     * The Conversation gathers the Brief. This writes the book's plan from
     * it — the working title, and what happens on each page — and that is
     * what a Guardian confirms. It is also what steers generation, so the
     * plan they correct is the book they get, not a caption about it. With
     * no authored Skeleton left, these lines are the *only* thing each page
     * is written from.
     *
     * A mutation because it costs a model call. It is still not a Credit:
     * nothing is created, and `blueprint` re-renders the result for free
     * every time the Brief or a family word changes. Only asking the agent
     * to think again comes back here.
     *
     * What bounds the agent: `composerOutputSchemaFor` fixes the page count
     * exactly, so a Short Story is a complete arc in six pages and never a
     * long one cut off (ADR 0004); `acceptArc` fills anything missing from
     * the plain arc, so the count holds whatever comes back; and
     * `buildBlueprint` re-checks every line against this Child's
     * Sensitivities and Crisis Routing, replacing any that fails with the
     * plain arc's line for that position. A composition that fails entirely
     * is the plain Blueprint — never an error a Guardian has to read.
     *
     * A revision carries a Guardian's own words, so it is gated exactly as a
     * Conversation turn is, before it reaches the agent.
     *
     * The agent also chooses the Story's Shape and writes its premise and
     * Takeaway (SM3), within the heavy-topic lock decided here. The
     * Storyline and the lock are written to the thread with the Arc.
     */
    plan: childProcedure
        .input(
            z.object({
                kind: skeletonKindSchema,
                brief: storyBriefSchema,
                /**
                 * The thread this plan belongs to. The transcript and the
                 * Template are read from it rather than carried by the
                 * browser, and the plan is written back to it so reopening
                 * the Blueprint costs no model call.
                 */
                conversationId: z.string().min(1).nullish(),
                /** A correction of a Blueprint the Guardian has already read. */
                revision: z
                    .object({
                        instruction: revisionSchema,
                        current: composedArcSchema,
                        /** The Storyline read with that plan. */
                        storyline: storylineInputSchema.optional(),
                    })
                    .optional(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            await assertKindAllowed(ctx, input.kind);
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            const engineProfile = engineProfileFrom(profile);
            const thread = input.conversationId
                ? await threadOrThrow(
                      ctx.db,
                      ctx.child.id,
                      input.conversationId,
                  )
                : null;
            const template = await templateOf(ctx.db, thread?.scenarioId);
            const transcript =
                thread && thread.transcript.length > 0
                    ? thread.transcript
                    : undefined;

            const audit = (
                outcome: "succeeded" | "refused" | "failed",
                outputs: unknown,
            ) =>
                recordGenerationEvent(ctx.db, {
                    requestId: ctx.requestId,
                    childId: ctx.child.id,
                    kind: "blueprint",
                    inputs: {
                        summary: input.brief.summary,
                        template: template?.slug ?? null,
                        revision: input.revision?.instruction ?? null,
                    },
                    outputs,
                    outcome,
                });

            /**
             * A revision is new Guardian text, so it meets the same gate a
             * Conversation turn meets, before it can steer anything (17.3).
             */
            if (input.revision) {
                const gate = await preGenerationGate(
                    ctx.ai,
                    {
                        intakeText: input.revision.instruction,
                        scenario: { sensitive: false },
                        improvised: false,
                    },
                    { requestId: ctx.requestId },
                );
                if (!gate.ok) {
                    await audit("refused", { reason: gate.reason });
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message:
                            gate.reason === "crisis"
                                ? "This was routed to resources, not a Story"
                                : "We can't plan a story around that",
                    });
                }
            }

            /**
             * The heavy-topic lock (SM3), decided here on the server and
             * kept on the thread. A locked Story is composed with Hard
             * feeling's instructions only, and a composition that comes back
             * as any other Shape is not used at all: its invented events
             * are exactly what the lock exists to keep out.
             */
            const { locked, topic } = await decideLock(ctx.ai, thread, {
                requestId: ctx.requestId,
            });

            let proposed: ProposedComposition | undefined;
            try {
                const { value } = await ctx.ai.text.generate(
                    {
                        role: "text.bulk",
                        schema: composerOutputSchemaFor(input.kind),
                        system: composeSystem(
                            locked ? [HARD_FEELING] : SHAPE_IDS,
                        ),
                        prompt: composePrompt({
                            child: {
                                name: profile.name,
                                ageBand: profile.ageBand,
                                pronouns: profile.pronouns,
                                cast: castFromProfile(engineProfile),
                            },
                            brief: input.brief,
                            beatCount: ARC_BEAT_COUNTS[input.kind],
                            avoidTopics: profile.sensitivities.topicsToAvoid,
                            transcript,
                            revision: input.revision
                                ? {
                                      instruction: input.revision.instruction,
                                      current: input.revision.current.beats,
                                      storyline: input.revision.storyline,
                                  }
                                : undefined,
                        }),
                    },
                    { requestId: ctx.requestId },
                );
                proposed = value;
            } catch (error) {
                /**
                 * A Blueprint that could not be composed is still a
                 * Blueprint: the plain arc of its Shape is generic and a
                 * Guardian can correct it. Failing the whole screen over the
                 * agent would make the front door less reliable than the
                 * shelf it replaced. When the contract refused an answer
                 * that did name a Shape, that Shape's plain arc is used.
                 */
                await audit("failed", {
                    error: error instanceof Error ? error.message : "unknown",
                });
                proposed = { shape: shapeNamedBy(error) };
            }
            if (locked && proposed?.shape !== HARD_FEELING) {
                proposed = undefined;
            }

            const shape = parseShapeId(proposed?.shape) ?? HARD_FEELING;
            const { arc, composed } = acceptArc({
                kind: input.kind,
                proposed,
                childName: profile.name,
                shape,
            });

            const blueprint = buildBlueprint({
                kind: input.kind,
                brief: input.brief,
                profile: engineProfile,
                arc,
                sensitivities: profile.sensitivities,
                template,
                // Said rather than guessed: this is the one place that knows
                // whether an agent actually wrote anything.
                composed,
                storyline: proposed,
                locked,
            });

            await audit("succeeded", {
                composed: blueprint.composed,
                rejected: blueprint.rejected,
                title: blueprint.title,
                arc: blueprint.arc,
                storyline: blueprint.storyline,
                topic,
            });

            const arcShown = arcFromBlueprint(blueprint);
            if (thread) {
                // What was shown is what the thread remembers, so coming
                // back to this URL shows the same plan rather than writing
                // a second one. The Storyline carries the lock with it.
                await saveThread(ctx.db, thread.id, {
                    arc: arcShown,
                    brief: input.brief,
                    storyline: blueprint.storyline,
                });
            }

            return {
                blueprint,
                /**
                 * The Arc and the Storyline as they survived their checks.
                 * The browser carries these back to `blueprint` and
                 * `start`, so what it holds is always what was shown —
                 * never a line already refused.
                 */
                arc: arcShown,
                storyline: blueprint.storyline,
            };
        }),

    /**
     * Creates a Story in `draft`: pins the Child's current Profile Version,
     * freezes the confirmed Blueprint, and dry-runs the page plan so an
     * unbuildable Arc fails here rather than mid-generation. Records the
     * Situation verbatim (E17.1) and the Template it began from, if any.
     *
     * The Blueprint is frozen here rather than at `generate` (E17.5,
     * revised) because a composed plan is not a function of the pinned
     * inputs: re-deriving it later would quietly give the Child a different
     * book from the one the Guardian confirmed. Under ADR 0009 that is the
     * whole record — there is no Skeleton version to pin, so the frozen
     * Blueprint's arc *is* what generation reads.
     *
     * Every line is re-checked against this Child's Sensitivities on the way
     * in, by `buildBlueprint`. The Storyline is too, and the heavy-topic
     * lock is enforced again against the thread (SM3): a confirm asking a
     * locked Story for another Shape or a Takeaway is refused before
     * anything is created.
     */
    start: childProcedure
        .input(
            z.object({
                kind: skeletonKindSchema,
                brief: storyBriefSchema,
                arc: composedArcSchema,
                /** The thread this Story came out of, when there was one. */
                conversationId: z.string().min(1).nullish(),
                /** The Storyline as confirmed; the thread's when absent. */
                storyline: storylineInputSchema.optional(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            await assertKindAllowed(ctx, input.kind);
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            const engineProfile = engineProfileFrom(profile);
            const thread = input.conversationId
                ? await threadOrThrow(
                      ctx.db,
                      ctx.child.id,
                      input.conversationId,
                  )
                : null;
            // A thread forked into a Film on the Blueprint (ADR 0013) is
            // started by the Film flow, never as a Book. Checked first, so
            // the reason names the Form rather than the Story it holds.
            if (thread?.form === "film") {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "This conversation is making a Film: it cannot be started as a Book",
                });
            }
            if (thread?.storyId) {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This conversation already made a story. Start a new one to tell it again.",
                });
            }
            const template = await templateOf(ctx.db, thread?.scenarioId);
            // The Situation is every Guardian line of the thread, which is
            // the verbatim record E17.1 asks for — assembled here rather
            // than trusted from the browser.
            const situation = thread ? situationFrom(thread.transcript) : "";

            const locked = storedLock(thread);
            assertStorylineConfirmable(input.storyline, locked);

            const blueprint = buildBlueprint({
                kind: input.kind,
                brief: input.brief,
                profile: engineProfile,
                arc: input.arc,
                sensitivities: profile.sensitivities,
                template,
                storyline:
                    input.storyline ??
                    storedStoryline(thread?.storyline) ??
                    undefined,
                locked,
            });

            // Dry-run: the same call generation will make, so an Arc that
            // cannot be planned fails before a Story row exists.
            try {
                buildPagePlan(
                    skeletonFromArc(
                        blueprint.arc.map((step) => ({
                            id: step.beatId,
                            label: step.label,
                            line: step.line,
                        })),
                        input.kind,
                    ),
                    engineProfile,
                    {},
                    { steers: arcSteers(blueprint.arc) },
                );
            } catch (error) {
                if (error instanceof EngineError) {
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: error.message,
                    });
                }
                throw error;
            }

            // Fail before the text pass is paid for, not after it.
            await assertCharacterSheetExists(ctx.db, profile.id);

            const [row] = await ctx.db
                .insert(story)
                .values({
                    childId: ctx.child.id,
                    // Provenance only: a Template prefilled the Brief, it did
                    // not supply the Story (ADR 0009).
                    scenarioId: template?.id ?? null,
                    skeletonVersionId: null,
                    profileVersionId: profile.id,
                    // This door makes Books (ADR 0013); the Film is forked
                    // from the thread by `film.start`.
                    form: "book",
                    intakeAnswers: {},
                    brief: input.brief,
                    situationText: situation.length >= 3 ? situation : null,
                    blueprint,
                })
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            if (thread) {
                // The thread now has a book at the end of it: it is the
                // answer to "which conversation made this", and it is
                // closed to further turns.
                await saveThread(ctx.db, thread.id, {
                    storyId: row.id,
                    status: "started",
                    brief: input.brief,
                });
            }
            return row;
        }),
    /**
     * Publishes the background generation job (F4) and moves the Story to
     * `generating`. The returned `jobId` is the Story id: progress streams
     * over SSE at /api/progress/[jobId] (F7).
     */
    generate: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            // A Film is generated by the Film flow, which first confirms its
            // Story Settings (ADR 0013); this door is the Book's.
            assertBookForm(existing);
            // A failed Story resumes instead of starting over: the job skips
            // every Page already written, so this fills the gaps and cannot
            // overwrite a Page a Guardian has since edited.
            if (existing.status !== "draft" && existing.status !== "failed") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: `A Story in "${existing.status}" cannot start generating`,
                });
            }
            // The one failure that does not resume: a safety gate will give
            // the same answer to the same Story, at the same cost.
            if (existing.failureCode === "refused") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "This Story was stopped by a safety check, so it cannot be carried on",
                });
            }

            // Checked against the Story's PINNED version, not the Child's
            // current one: a resume must find the same sheet the Story was
            // started against.
            await assertCharacterSheetExists(ctx.db, existing.profileVersionId);

            /**
             * The Blueprint was frozen at `start` (E17.5, revised), and
             * under ADR 0009 it is the Story's only record of its Arc —
             * there is no Skeleton version to re-derive one from. A Story
             * without one cannot be generated into the book its Guardian
             * confirmed, so it is a precondition rather than something to
             * reconstruct.
             *
             * A resume keeps the Blueprint it has: the inputs have not
             * changed, and neither may the record.
             */
            if (!existing.blueprint) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "This Story has no confirmed plan, so there is nothing to generate",
                });
            }

            const [updated] = await ctx.db
                .update(story)
                .set({
                    status: "generating",
                    failureReason: null,
                    failureCode: null,
                })
                .where(eq(story.id, existing.id))
                .returning();

            const result = await ctx.jobs.publish(
                "story/generate",
                { storyId: existing.id },
                {
                    requestId: ctx.requestId,
                    // Per start, not per Story: a resume is a new submission,
                    // while a double-click inside one is still suppressed.
                    idempotencyKey: `story-generate-${existing.id}-${
                        updated?.updatedAt.getTime() ?? 0
                    }`,
                },
            );

            return { jobId: existing.id, published: result.published };
        }),

    /**
     * Edits the generated title and/or dedication (S6). Stored on the Story
     * row, so regenerating a Page (S10) can never undo the edit. Blocked
     * while generating: the job would race the edit and overwrite it.
     */
    updateTitleDedication: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                title: z.string().min(1).max(200).optional(),
                dedication: z.string().min(1).max(500).optional(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            if (input.title === undefined && input.dedication === undefined) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "Nothing to update",
                });
            }
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertBookForm(existing);
            assertEditable(existing.status);
            const [row] = await ctx.db
                .update(story)
                .set({
                    ...(input.title !== undefined && { title: input.title }),
                    ...(input.dedication !== undefined && {
                        dedication: input.dedication,
                    }),
                })
                .where(eq(story.id, existing.id))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /**
     * Edits the Parent Letter (S6). The shape is `parentLetterSchema`: the
     * exactly-three conversation prompts invariant holds for edits too.
     */
    updateParentLetter: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                parentLetter: parentLetterSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertBookForm(existing);
            assertEditable(existing.status);
            const [row] = await ctx.db
                .update(story)
                .set({ parentLetter: input.parentLetter })
                .where(eq(story.id, existing.id))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /**
     * Regenerates exactly one Page's illustration (S9). A direct call to the
     * same `illustratePage` the generation job fans out — one image call,
     * written under a NEW content-addressed key and repointed, so the old
     * object survives and no other Page (or a Guardian's text edit) is
     * touched. Allowed only while the Story is in `ready_for_review`: any
     * other state — generating, failed, or a post-review state such as being
     * finalised into a Book (S10) — is refused, unknown states included.
     */
    retryPageIllustration: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                pageNumber: z.number().int().min(1),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertBookForm(existing);
            if (existing.status !== "ready_for_review") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "A Page's illustration can only be regenerated while the Story is in review",
                });
            }
            // The S10 retry budget bounds art retries too. The tier is
            // resolved once here; the counter itself lives on the Story.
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
            const [pageRow] = await ctx.db
                .select({ id: page.id })
                .from(page)
                .where(
                    and(
                        eq(page.storyId, existing.id),
                        eq(page.pageNumber, input.pageNumber),
                    ),
                )
                .limit(1);
            if (!pageRow) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Page not found",
                });
            }

            // Count the retry first: the regeneration-rate metric measures
            // Guardian dissatisfaction, so an attempt counts even if the
            // image call then fails.
            const attempt = existing.illustrationRetryCount + 1;
            await ctx.db
                .update(story)
                .set({ illustrationRetryCount: attempt })
                .where(eq(story.id, existing.id));

            const { artKey } = await illustratePage(
                { db: ctx.db, ai: ctx.ai, storage: ctx.storage },
                {
                    storyId: existing.id,
                    pageNumber: input.pageNumber,
                    attempt,
                },
                { requestId: ctx.requestId },
            );

            return {
                artKey,
                artUrl: await ctx.storage.signedUrl(
                    "private",
                    artKey,
                    ART_URL_TTL_SECONDS,
                ),
                illustrationRetryCount: attempt,
            };
        }),

    /**
     * One Story with its Pages in order. Art lives in the PRIVATE bucket
     * (Child content), so reads go through short-lived signed URLs; the
     * stored keys themselves never leave the server as fetchable locations.
     */
    get: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            const rows = await ctx.db
                .select()
                .from(page)
                .where(eq(page.storyId, existing.id))
                .orderBy(asc(page.pageNumber));
            const signed = (key: string | null) =>
                key
                    ? ctx.storage.signedUrl(
                          "private",
                          key as StorageKey,
                          ART_URL_TTL_SECONDS,
                      )
                    : Promise.resolve(null);
            const pages = await Promise.all(
                rows.map(async (row) => ({
                    ...row,
                    artUrl: await signed(row.artKey),
                })),
            );
            return {
                ...existing,
                coverUrl: await signed(existing.coverKey),
                pages,
            };
        }),

    /**
     * Inline text edit (S10): the Guardian's own words on one Page. Stored on
     * the Page row, so regenerating a DIFFERENT Page can never undo it. The
     * Guardian is the author here: no model call, no reading-level check.
     */
    updatePageText: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                pageNumber: z.number().int().min(1),
                text: z.string().min(1).max(2000),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertBookForm(existing);
            assertEditable(existing.status);
            // The Scene Note was written for the old words; the next
            // illustration writes a fresh one from the Guardian's (ADR 0012).
            const [row] = await ctx.db
                .update(page)
                .set({ text: input.text, sceneNote: null })
                .where(
                    and(
                        eq(page.storyId, existing.id),
                        eq(page.pageNumber, input.pageNumber),
                    ),
                )
                .returning();
            if (!row) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Page not found",
                });
            }
            return row;
        }),

    /**
     * Where the words sit on one Page: over the quiet band at the bottom of
     * the picture (the default every illustration is drawn for) or at the
     * top. A Guardian's choice per page, read by the reader and by every
     * Edition. Changing it redraws nothing by itself; the next "draw it
     * again" asks the illustrator to leave the chosen band quiet.
     */
    updatePageTextPlacement: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                pageNumber: z.number().int().min(1),
                placement: textPlacementSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertBookForm(existing);
            assertEditable(existing.status);
            const [row] = await ctx.db
                .update(page)
                .set({ textPlacement: input.placement })
                .where(
                    and(
                        eq(page.storyId, existing.id),
                        eq(page.pageNumber, input.pageNumber),
                    ),
                )
                .returning();
            if (!row) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Page not found",
                });
            }
            return row;
        }),

    /**
     * Regenerates one Page's TEXT (S10): the same single model call the job
     * made for this Page — same plan from the pinned Skeleton and Profile
     * Version, same Reading Level check (S5), same post-generation gate
     * (S14) — bounded by the tier's retry budget. Every attempt counts
     * against `text_retry_count`, so the under-15% regeneration target is
     * measurable. Art regeneration is S9's, with its own counter.
     */
    regeneratePageText: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                pageNumber: z.number().int().min(1),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertBookForm(existing);
            assertEditable(existing.status);
            if (existing.status !== "ready_for_review") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "Only a Story in review can regenerate a Page",
                });
            }

            // Tier resolved once at the mutation; the counter is the Story's.
            if (
                existing.textRetryCount >= RETRY_BUDGETS[await resolveTier(ctx)]
            ) {
                throw new TRPCError({
                    code: "TOO_MANY_REQUESTS",
                    message: "This Story has used its text regeneration budget",
                });
            }

            const [pageRow] = await ctx.db
                .select()
                .from(page)
                .where(
                    and(
                        eq(page.storyId, existing.id),
                        eq(page.pageNumber, input.pageNumber),
                    ),
                )
                .limit(1);
            if (!pageRow) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Page not found",
                });
            }

            // Counted before the model call: the budget bounds spend, so a
            // rejected or failed attempt consumes a retry too.
            await ctx.db
                .update(story)
                .set({ textRetryCount: existing.textRetryCount + 1 })
                .where(eq(story.id, existing.id));

            const [pinned] = await ctx.db
                .select()
                .from(profileVersion)
                .where(eq(profileVersion.id, existing.profileVersionId))
                .limit(1);
            if (!pinned) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            // A retry reads the *pinned* Version rather than the current one,
            // so it has to widen for itself (ADR 0011).
            const profile = {
                ...pinned,
                sensitivities: await widenSensitivities(
                    ctx.db,
                    existing.childId,
                    pinned.sensitivities,
                ),
            };

            /**
             * The identical deterministic plan the job built (S4). For a
             * composed Story that means rebuilding it from the frozen
             * Blueprint's Arc, exactly as the job does: a regenerated Page
             * must be a new attempt at the *same* page of the *same* plan,
             * not a page of a book the Guardian never confirmed.
             */
            const engineProfile = engineProfileFrom(profile);
            let plan: Awaited<ReturnType<typeof rebuildPagePlan>>;
            try {
                plan = await rebuildPagePlan(ctx.db, existing, engineProfile);
            } catch (error) {
                if (error instanceof NoPlanError) {
                    throw new TRPCError({
                        code: "PRECONDITION_FAILED",
                        message: error.message,
                    });
                }
                throw error;
            }
            const planned = plan.pages.find(
                (p) => p.pageNumber === input.pageNumber,
            );
            if (!planned) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }

            const audit = (
                outcome: "succeeded" | "refused" | "failed",
                outputs?: unknown,
            ) =>
                recordGenerationEvent(ctx.db, {
                    requestId: ctx.requestId,
                    childId: ctx.child.id,
                    kind: "page_text",
                    skeletonVersionId: existing.skeletonVersionId,
                    inputs: {
                        storyId: existing.id,
                        pageNumber: input.pageNumber,
                    },
                    outputs,
                    outcome,
                });

            try {
                const { text, sceneNote } = await writePageText(
                    ctx.ai,
                    {
                        planned,
                        readingLevel: engineProfile.readingLevel,
                        sensitivities: profile.sensitivities,
                    },
                    { requestId: ctx.requestId },
                );

                const [row] = await ctx.db
                    .update(page)
                    .set({ text, sceneNote })
                    .where(eq(page.id, pageRow.id))
                    .returning();
                if (!row) {
                    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
                }
                await audit("succeeded", { pageNumber: input.pageNumber });
                return row;
            } catch (error) {
                // A refusal or a Reading Level miss is a recorded outcome
                // with a Guardian-facing message, not a 500.
                if (error instanceof GuardianFacingError) {
                    await audit(
                        error.code === "refused" ? "refused" : "failed",
                    );
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: error.message,
                    });
                }
                if (!(error instanceof TRPCError)) {
                    await audit("failed");
                }
                throw error;
            }
        }),

    /**
     * Finalise (S10, ADR 0002): freezes the previewed Story into a `book`
     * row — Page texts, art keys, Cover, title, dedication, Parent Letter and
     * the pinned Skeleton and Profile Versions — and moves the Story to
     * `finalised`. A Book never changes: nothing ever updates a `book` row,
     * and `assertEditable` blocks every later edit or regeneration. Only a
     * Story the Guardian can preview (`ready_for_review`) can be finalised,
     * so nothing reaches a Child unreviewed.
     */
    finalise: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertBookForm(existing);
            if (existing.status !== "ready_for_review") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        existing.status === "finalised"
                            ? "This Story is already a Book"
                            : "Only a previewed Story (ready for review) can be finalised",
                });
            }

            const rows = await ctx.db
                .select()
                .from(page)
                .where(eq(page.storyId, existing.id))
                .orderBy(asc(page.pageNumber));
            const content: BookContent = {
                title: existing.title,
                dedication: existing.dedication,
                parentLetter: existing.parentLetter,
                pages: rows.map((row) => ({
                    pageNumber: row.pageNumber,
                    text: row.text,
                    artKey: row.artKey,
                    textPlacement: row.textPlacement,
                })),
                coverKey: existing.coverKey,
                skeletonVersionId: existing.skeletonVersionId,
                profileVersionId: existing.profileVersionId,
                // The shape the art was drawn in (ADR 0012), so every
                // Edition lays the page out to it.
                format: resolveStorySettings(
                    existing.blueprint?.settings ?? existing.brief?.settings,
                    existing.createdAt,
                ).format,
            };

            const [row] = await ctx.db
                .insert(book)
                .values({
                    childId: ctx.child.id,
                    storyId: existing.id,
                    content,
                })
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            await ctx.db
                .update(story)
                .set({ status: "finalised" })
                .where(eq(story.id, existing.id));

            /**
             * The Editions are rendered now, by job (ADR 0012): a Book is
             * readable and downloadable minutes after Finalise without
             * anyone asking. The tier is resolved here, where there is a
             * session to resolve it for, and carried on the event: a job
             * has no Guardian to ask Polar about. A publish that fails is
             * not a failed Finalise — the Book exists, and opening it
             * renders the Edition on the spot.
             */
            const watermark = (await resolveTier(ctx)) === "free";
            try {
                await ctx.jobs.publish(
                    "book/render-editions",
                    { bookId: row.id, childId: ctx.child.id, watermark },
                    {
                        requestId: ctx.requestId,
                        idempotencyKey: `book-render-${row.id}`,
                    },
                );
            } catch {
                // Deliberately swallowed: see above.
            }
            return row;
        }),

    /**
     * One editing turn (ADR 0012): the Conversation continues after the
     * Preview, and now it can act.
     *
     * The Guardian's line meets the same gate every turn meets, then an
     * editor agent reads the book as it stands and answers with a line and
     * a list of actions — rewrite this page, add one here, take that one
     * out, change a Setting. The actions are checked against the pages that
     * exist and the kind's ceiling, appended to the thread that made the
     * Story, and carried out by job: the Story is `generating` until they
     * land, then back in review. A turn with no actions is a question or an
     * answer, and costs nothing beyond the call.
     */
    edit: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                text: situationSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            assertBookForm(existing);
            if (existing.status !== "ready_for_review") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        existing.status === "generating"
                            ? "The Story is still being drawn; say more once it is back"
                            : "Only a Story in review can be edited",
                });
            }
            if (!existing.blueprint) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message: "This Story has no plan to edit",
                });
            }
            const [pinned] = await ctx.db
                .select()
                .from(profileVersion)
                .where(eq(profileVersion.id, existing.profileVersionId))
                .limit(1);
            if (!pinned) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            const rows = await ctx.db
                .select()
                .from(page)
                .where(eq(page.storyId, existing.id))
                .orderBy(asc(page.pageNumber));

            const thread = await editThreadFor(ctx.db, existing);
            const text = input.text.trim();

            const audit = (
                outcome: "succeeded" | "refused" | "failed",
                outputs: unknown,
            ) =>
                recordGenerationEvent(ctx.db, {
                    requestId: ctx.requestId,
                    childId: ctx.child.id,
                    kind: "conversation",
                    inputs: {
                        conversationId: thread.id,
                        storyId: existing.id,
                        edit: true,
                        latest: text,
                    },
                    outputs,
                    outcome,
                });

            const gate = await preGenerationGate(
                ctx.ai,
                {
                    intakeText: text,
                    scenario: { sensitive: false },
                    improvised: false,
                },
                { requestId: ctx.requestId },
            );
            if (!gate.ok) {
                await audit("refused", { reason: gate.reason });
                if (gate.reason === "crisis") {
                    return {
                        outcome: "routed" as const,
                        resources: gate.resources,
                    };
                }
                return { outcome: "rejected" as const };
            }

            const pending = [
                ...thread.transcript,
                { role: "guardian" as const, text },
            ];
            const settings = resolveStorySettings(
                existing.blueprint.settings ?? existing.brief?.settings,
                existing.createdAt,
            );
            const arc = existing.blueprint.arc;
            const prompt = editPrompt({
                child: {
                    name: pinned.name,
                    ageBand: pinned.ageBand,
                    pronouns: pinned.pronouns,
                },
                story: {
                    title: existing.title ?? existing.blueprint.title ?? null,
                    kind: existing.blueprint.kind === "full" ? "full" : "short",
                    settings,
                    pages: rows.map((row, index) => ({
                        pageNumber: row.pageNumber,
                        label: arc[index]?.label ?? `Page ${row.pageNumber}`,
                        line: arc[index]?.line ?? "",
                        text: row.text,
                    })),
                },
                transcript: pending,
            });

            let verdict: EditVerdict;
            try {
                const { value } = await ctx.ai.text.generate(
                    {
                        role: "text.bulk",
                        schema: editSchema(),
                        system: EDIT_SYSTEM,
                        prompt,
                    },
                    { requestId: ctx.requestId },
                );
                verdict = editVerdictSchema.parse(value);
            } catch (error) {
                await audit("failed", {
                    error: error instanceof Error ? error.message : "unknown",
                });
                throw new TRPCError({
                    code: "INTERNAL_SERVER_ERROR",
                    message:
                        "The editor did not answer. Nothing was changed; try again in a moment.",
                });
            }

            const { accepted, refused } = acceptEditActions(verdict.actions, {
                kind: existing.blueprint.kind === "full" ? "full" : "short",
                pageCount: rows.length,
            });

            await saveThread(ctx.db, thread.id, {
                transcript: [
                    ...pending,
                    { role: "agent", text: verdict.reply },
                ],
            });
            await audit("succeeded", {
                reply: verdict.reply,
                actions: accepted,
                refused,
            });

            if (accepted.length === 0) {
                return {
                    outcome: "answered" as const,
                    reply: verdict.reply,
                    actions: [],
                    working: false,
                };
            }

            const [updated] = await ctx.db
                .update(story)
                .set({ status: "generating" })
                .where(eq(story.id, existing.id))
                .returning();
            await ctx.jobs.publish(
                "story/edit",
                { storyId: existing.id, actions: accepted },
                {
                    requestId: ctx.requestId,
                    idempotencyKey: `story-edit-${existing.id}-${
                        updated?.updatedAt.getTime() ?? 0
                    }`,
                },
            );
            return {
                outcome: "answered" as const,
                reply: verdict.reply,
                actions: accepted,
                working: true,
            };
        }),

    /** The editing thread of a Story: every turn since the first telling. */
    editThread: childProcedure
        .input(z.object({ storyId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            // The editor's thread belongs to the Book's Preview; a Film has
            // no editor to show.
            assertBookForm(existing);
            const [thread] = await ctx.db
                .select()
                .from(storyConversation)
                .where(eq(storyConversation.storyId, existing.id))
                .orderBy(desc(storyConversation.updatedAt))
                .limit(1);
            return {
                conversationId: thread?.id ?? null,
                transcript: thread?.transcript ?? [],
            };
        }),

    /**
     * A Revision (ADR 0012): a new Story cloned from a Book's frozen
     * content so a Guardian can keep editing — rewrite, add or remove a
     * page, change a Setting — and finalise a new Book. The original Book
     * is untouched (ADR 0002); both sit in the Library. The conversation
     * that made the Book comes along, so the editor knows the whole story.
     */
    revise: childProcedure
        .input(z.object({ bookId: z.string().min(1) }))
        .mutation(async ({ ctx, input }) => {
            const [found] = await ctx.db
                .select()
                .from(book)
                .where(
                    and(
                        eq(book.id, input.bookId),
                        eq(book.childId, ctx.child.id),
                    ),
                )
                .limit(1);
            if (!found) {
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Book not found",
                });
            }
            const source = await getStoryOrThrow(
                ctx.db,
                found.storyId,
                ctx.child.id,
            );
            // No Revision of a Film (ADR 0013): a Book's door only.
            assertBookForm(source);
            const rows = await ctx.db
                .select()
                .from(page)
                .where(eq(page.storyId, source.id))
                .orderBy(asc(page.pageNumber));

            const [cloned] = await ctx.db
                .insert(story)
                .values({
                    childId: source.childId,
                    scenarioId: source.scenarioId,
                    skeletonVersionId: source.skeletonVersionId,
                    profileVersionId: source.profileVersionId,
                    status: "ready_for_review",
                    title: found.content.title,
                    dedication: found.content.dedication,
                    parentLetter: found.content.parentLetter,
                    intakeAnswers: source.intakeAnswers,
                    brief: source.brief,
                    situationText: source.situationText,
                    mapping: source.mapping,
                    blueprint: source.blueprint,
                    coverKey: found.content.coverKey,
                    coverSceneNote: source.coverSceneNote,
                })
                .returning();
            if (!cloned) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            // Content-addressed art keys are immutable objects (F2), so the
            // Revision shares them until a page is drawn again.
            if (rows.length > 0) {
                await ctx.db.insert(page).values(
                    rows.map((row) => ({
                        storyId: cloned.id,
                        pageNumber: row.pageNumber,
                        beatId: row.beatId,
                        variantId: row.variantId,
                        text:
                            found.content.pages.find(
                                (p) => p.pageNumber === row.pageNumber,
                            )?.text ?? row.text,
                        sceneNote: row.sceneNote,
                        artKey:
                            found.content.pages.find(
                                (p) => p.pageNumber === row.pageNumber,
                            )?.artKey ?? row.artKey,
                    })),
                );
            }
            const [thread] = await ctx.db
                .select()
                .from(storyConversation)
                .where(eq(storyConversation.storyId, source.id))
                .orderBy(desc(storyConversation.updatedAt))
                .limit(1);
            await openThread(ctx.db, ctx.child.id, {
                title: thread?.title ?? found.content.title ?? null,
                brief: source.brief,
                scenarioId: source.scenarioId,
                status: "started",
                transcript: thread?.transcript ?? [],
            }).then((opened) =>
                saveThread(ctx.db, opened.id, {
                    storyId: cloned.id,
                    arc: thread?.arc ?? null,
                }),
            );
            await recordGenerationEvent(ctx.db, {
                requestId: ctx.requestId,
                childId: ctx.child.id,
                kind: "story",
                skeletonVersionId: source.skeletonVersionId,
                inputs: { revisionOf: found.id, storyId: cloned.id },
                outputs: null,
                outcome: "succeeded",
            });
            return cloned;
        }),

    /** Every Story for this Child, newest first. */
    listForChild: childProcedure.query(async ({ ctx }) => {
        return ctx.db
            .select()
            .from(story)
            .where(eq(story.childId, ctx.child.id))
            .orderBy(desc(story.createdAt));
    }),
});
