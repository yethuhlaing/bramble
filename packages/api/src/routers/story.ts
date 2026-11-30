import type { Database } from "@bramble/db";
import { book, type BookContent } from "@bramble/db/schema/book";
import { characterSheet } from "@bramble/db/schema/character-sheet";
import { storyConversation } from "@bramble/db/schema/conversation";
import { profileVersion } from "@bramble/db/schema/child";
import type { StorageKey } from "@bramble/storage";
import {
    page,
    scenario,
    skeletonVersion,
    story,
    type StoryStatus,
} from "@bramble/db/schema/story";
import {
    acceptArc,
    ARC_BEAT_COUNTS,
    arcFromBlueprint,
    arcSteers,
    authoredText,
    buildBlueprint,
    buildPagePlan,
    castFromProfile,
    checkReadingLevel,
    composePrompt,
    composedArcSchema,
    composedArcSchemaFor,
    COMPOSE_SYSTEM,
    EngineError,
    parentLetterSchema,
    parseSkeleton,
    renderPageText,
    steersFrom,
    revisionSchema,
    sensitiveScenarioNotice,
    situationFrom,
    situationSchema,
    skeletonFromArc,
    skeletonKindSchema,
    storyBriefSchema,
    type BlueprintTemplate,
    type EngineProfile,
    type StoryBrief,
} from "@bramble/story";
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
import { postGenerationGate, preGenerationGate } from "../safety";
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

async function getStoryOrThrow(db: Database, storyId: string, childId: string) {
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
async function assertCharacterSheetExists(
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
function engineProfileFrom(profile: ProfileVersionRow): EngineProfile {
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
async function currentProfileOrThrow(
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
function acceptStoredArc(stored: unknown) {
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
async function templateOf(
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
 * The page plan a Story was generated from, rebuilt.
 *
 * A composed Story (ADR 0009) has no Skeleton version: its Arc was frozen
 * in the Blueprint at `start`, so that is what the plan comes from, and
 * `skeletonFromArc` turns it back into the Skeleton the engine plans. A
 * Story made before ADR 0009 still has its authored Skeleton. Either way the
 * result is the plan the job built, which is the only thing that makes a
 * regenerated Page a new attempt at the same page.
 */
async function rebuildPagePlan(
    db: Database,
    storyRow: typeof story.$inferSelect,
    engineProfile: EngineProfile,
) {
    const arc = storyRow.blueprint?.arc ?? [];
    if (storyRow.skeletonVersionId === null) {
        if (arc.length === 0) {
            throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message: "This Story has no confirmed plan to regenerate from",
            });
        }
        return buildPagePlan(
            skeletonFromArc(
                arc.map((step) => ({
                    id: step.beatId,
                    label: step.label,
                    line: step.line,
                })),
                storyRow.blueprint?.kind === "full" ? "full" : "short",
            ),
            engineProfile,
            {},
            {
                steers: arcSteers(arc),
                context: {
                    title:
                        storyRow.blueprint?.title ??
                        `A story for ${engineProfile.name}`,
                    summary:
                        storyRow.blueprint?.summary ??
                        storyRow.brief?.summary ??
                        storyRow.situationText ??
                        "",
                    cast: storyRow.blueprint?.cast ?? [],
                    arc: arc.map((step) => ({
                        label: step.label,
                        line: step.line,
                    })),
                },
            },
        );
    }

    const [version] = await db
        .select()
        .from(skeletonVersion)
        .where(eq(skeletonVersion.id, storyRow.skeletonVersionId))
        .limit(1);
    if (!version) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    }
    return buildPagePlan(
        parseSkeleton(version.content),
        engineProfile,
        storyRow.intakeAnswers,
        { steers: steersFrom(arc) },
    );
}

/**
 * The free tier is the complete Short Story (ADR 0004): no card, no tier
 * check. A FULL Book is the one-off unlock, answered by Polar — never by a
 * column of ours.
 */
async function assertKindAllowed(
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
     */
    converseStream: childProcedure
        .input(
            z.object({
                conversationId: z.string().min(1).nullish(),
                text: situationSchema,
            }),
        )
        .mutation(async function* ({ ctx, input }) {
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
    conversations: childProcedure.query(async ({ ctx }) => {
        const rows = await listThreads(ctx.db, ctx.child.id);
        return rows.map((row) => ({
            id: row.id,
            title: row.title,
            status: row.status,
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
                transcript: row.transcript,
                brief: row.brief,
                arc: acceptStoredArc(row.arc),
                templateId: row.scenarioId,
                storyId: row.storyId,
                updatedAt: row.updatedAt,
            };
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
     * The Arc that comes in has crossed a browser, so every line is
     * re-checked against this Child's Sensitivities by `buildBlueprint`, the
     * same way it will be again at `start`.
     */
    blueprint: childProcedure
        .input(
            z.object({
                kind: skeletonKindSchema,
                brief: storyBriefSchema,
                arc: composedArcSchema,
                templateId: z.string().min(1).nullish(),
            }),
        )
        .query(async ({ ctx, input }) => {
            await assertKindAllowed(ctx, input.kind);
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            const template = await templateOf(ctx.db, input.templateId);
            return {
                blueprint: buildBlueprint({
                    kind: input.kind,
                    brief: input.brief,
                    profile: engineProfileFrom(profile),
                    arc: input.arc,
                    sensitivities: profile.sensitivities,
                    template,
                }),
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
     * What bounds the agent: `composedArcSchemaFor` fixes the page count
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

            let proposed: unknown;
            try {
                const { value } = await ctx.ai.text.generate(
                    {
                        role: "text.bulk",
                        schema: composedArcSchemaFor(input.kind),
                        system: COMPOSE_SYSTEM,
                        prompt: composePrompt({
                            child: {
                                name: profile.name,
                                ageBand: profile.ageBand,
                                pronouns: profile.pronouns,
                                cast: castFromProfile(engineProfile),
                            },
                            brief: input.brief,
                            beatCount: ARC_BEAT_COUNTS[input.kind],
                            transcript,
                            revision: input.revision
                                ? {
                                      instruction: input.revision.instruction,
                                      current: input.revision.current.beats,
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
                 * Blueprint: the plain arc is generic and a Guardian can
                 * correct it. Failing the whole screen over the agent would
                 * make the front door less reliable than the shelf it
                 * replaced.
                 */
                await audit("failed", {
                    error: error instanceof Error ? error.message : "unknown",
                });
                proposed = undefined;
            }

            const { arc, composed } = acceptArc({
                kind: input.kind,
                proposed: proposed as
                    | { title?: unknown; beats?: readonly unknown[] }
                    | undefined,
                childName: profile.name,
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
            });

            await audit("succeeded", {
                composed: blueprint.composed,
                rejected: blueprint.rejected,
                title: blueprint.title,
                arc: blueprint.arc,
            });

            const arcShown = arcFromBlueprint(blueprint);
            if (thread) {
                // What was shown is what the thread remembers, so coming
                // back to this URL shows the same plan rather than writing
                // a second one.
                await saveThread(ctx.db, thread.id, {
                    arc: arcShown,
                    brief: input.brief,
                });
            }

            return {
                blueprint,
                /**
                 * The Arc as it survived its checks. The browser carries
                 * this back to `blueprint` and `start`, so what it holds is
                 * always what was shown — never a line already refused.
                 */
                arc: arcShown,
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
     * in, by `buildBlueprint`.
     */
    start: childProcedure
        .input(
            z.object({
                kind: skeletonKindSchema,
                brief: storyBriefSchema,
                arc: composedArcSchema,
                /** The thread this Story came out of, when there was one. */
                conversationId: z.string().min(1).nullish(),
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

            const blueprint = buildBlueprint({
                kind: input.kind,
                brief: input.brief,
                profile: engineProfile,
                arc: input.arc,
                sensitivities: profile.sensitivities,
                template,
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
            assertEditable(existing.status);
            const [row] = await ctx.db
                .update(page)
                .set({ text: input.text })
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
            const plan = await rebuildPagePlan(ctx.db, existing, engineProfile);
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
                const schema = z.object(
                    Object.fromEntries(
                        planned.slots.map((slot) => [
                            slot.name,
                            z.string().min(1),
                        ]),
                    ),
                );
                const { value } = await ctx.ai.text.generate(
                    {
                        role: "text.bulk",
                        schema,
                        prompt: planned.prompt,
                    },
                    { requestId: ctx.requestId },
                );
                const text = renderPageText(planned, value);

                // S5: measured on what the model wrote, exactly as in the
                // job — the fixed template around the slots is the engine's,
                // chosen by Age Band, and no regeneration can shorten it.
                const report = checkReadingLevel(
                    authoredText(planned, value),
                    engineProfile.readingLevel,
                );
                if (!report.ok) {
                    await audit("failed");
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: `Regenerated text violates the ${engineProfile.readingLevel} Reading Level: ${report.violations.join("; ")}`,
                    });
                }
                // S14 gate 2: a not-ok output is discarded, never persisted.
                const verdict = await postGenerationGate(
                    ctx.ai,
                    { text, sensitivities: profile.sensitivities },
                    { requestId: ctx.requestId },
                );
                if (!verdict.ok) {
                    await audit("refused");
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: `Blocked by a safety gate: ${verdict.reason}`,
                    });
                }

                const [row] = await ctx.db
                    .update(page)
                    .set({ text })
                    .where(eq(page.id, pageRow.id))
                    .returning();
                if (!row) {
                    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
                }
                await audit("succeeded", { pageNumber: input.pageNumber });
                return row;
            } catch (error) {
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
                })),
                coverKey: existing.coverKey,
                skeletonVersionId: existing.skeletonVersionId,
                profileVersionId: existing.profileVersionId,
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
            return row;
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
