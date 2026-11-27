import type { Database } from "@bramble/db";
import { book, type BookContent } from "@bramble/db/schema/book";
import { characterSheet } from "@bramble/db/schema/character-sheet";
import { profileVersion } from "@bramble/db/schema/child";
import type { StorageKey } from "@bramble/storage";
import {
    page,
    scenario,
    situationSignal,
    skeletonVersion,
    story,
    type StoryIntakeAnswers,
    type StoryMapping,
    type StoryStatus,
} from "@bramble/db/schema/story";
import {
    acceptHeard,
    acceptPrefill,
    authoredArc,
    authoredText,
    composePrompt,
    compositionSchema,
    compositionSchemaFor,
    COMPOSE_SYSTEM,
    revisionSchema,
    steersFrom,
    conversationPrompt,
    conversationSchemaFor,
    conversationTranscriptSchema,
    conversationVerdictSchema,
    CONVERSATION_SYSTEM,
    decideConversation,
    guardianTurns,
    situationFrom,
    buildBlueprint,
    buildPagePlan,
    castFromProfile,
    checkReadingLevel,
    detectCrisis,
    EngineError,
    intakeQuestionsSchema,
    mappingVerdictSchema,
    parseSkeleton,
    parentLetterSchema,
    prefillSchemaFor,
    renderPageText,
    resolveMapping,
    sensitiveScenarioNotice,
    situationSchema,
    skeletonKindSchema,
    storyMappingSchema,
    validateIntakeAnswers,
    type Blueprint,
    type ComposedBeat,
    type EngineProfile,
    type IntakeAnswers,
    type IntakeQuestion,
    type MappableScenario,
} from "@bramble/story";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";

import type { Context } from "../context";
import { recordGenerationEvent } from "../generation-events";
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

/** Parses, validates and returns the answers, or throws BAD_REQUEST (S3). */
function validateAnswersOrThrow(
    questions: unknown,
    answers: Record<string, unknown>,
): StoryIntakeAnswers {
    const parsedQuestions = intakeQuestionsSchema.safeParse(questions);
    if (!parsedQuestions.success) {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "This Scenario has no Intake questions authored yet",
        });
    }
    const result = validateIntakeAnswers(parsedQuestions.data, answers);
    if (!result.ok) {
        throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Invalid Intake answers: ${result.errors
                .map((e) => `${e.key}: ${e.message}`)
                .join("; ")}`,
        });
    }
    return result.answers;
}

type ScenarioRow = typeof scenario.$inferSelect;
type SkeletonVersionRow = typeof skeletonVersion.$inferSelect;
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

/** The Child's current Profile Version, which a new Story pins. */
async function currentProfileOrThrow(
    db: Database,
    childRow: { currentProfileVersionId: string | null },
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
    return profile;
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

/** The live Skeleton version of one kind, newest first. */
async function liveSkeletonOrThrow(
    db: Database,
    scenarioId: string,
    kind: "full" | "short",
): Promise<SkeletonVersionRow> {
    const [version] = await db
        .select()
        .from(skeletonVersion)
        .where(
            and(
                eq(skeletonVersion.scenarioId, scenarioId),
                eq(skeletonVersion.kind, kind),
                eq(skeletonVersion.status, "live"),
            ),
        )
        .orderBy(desc(skeletonVersion.version))
        .limit(1);
    if (!version) {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: `This Scenario has no live ${kind} Skeleton`,
        });
    }
    return version;
}

/** The authored questions, or none: a Scenario without them has no Intake. */
function questionsOf(scenarioRow: ScenarioRow): IntakeQuestion[] {
    const parsed = intakeQuestionsSchema.safeParse(scenarioRow.intakeQuestions);
    return parsed.success ? parsed.data : [];
}

/** How a Story reached its Scenario when a Guardian tapped the shelf. */
function catalogueMapping(scenarioRow: ScenarioRow): StoryMapping {
    return {
        source: "catalogue",
        scenarioId: scenarioRow.id,
        slug: scenarioRow.slug,
        confidence: null,
        overridden: false,
        proposedSlug: null,
    };
}

/**
 * What `blueprint` and `start` share: the Scenario, its live Skeleton of the
 * asked kind, the Child's current Profile Version and the validated answers.
 * The paid tier check for a full Book lives here too (ADR 0004): the Short
 * Skeleton needs no card.
 */
async function resolveStoryInputs(
    ctx: Context & { child: { currentProfileVersionId: string | null } },
    input: {
        scenarioId: string;
        kind: "full" | "short";
        intakeAnswers: Record<string, unknown>;
    },
) {
    const scenarioRow = await getScenarioOrThrow(ctx.db, input.scenarioId);

    // The free tier is the complete Short Skeleton story (ADR 0004):
    // no card, no tier check. A FULL Book is the one-off unlock,
    // answered by Polar — never by a column of ours.
    if (input.kind === "full") {
        const tier = await resolveTier(ctx);
        if (tier !== "paid") {
            throw new TRPCError({
                code: "FORBIDDEN",
                message:
                    "A full Book needs the one-off unlock; the free tier tells the complete short story",
            });
        }
    }

    const answers = validateAnswersOrThrow(
        scenarioRow.intakeQuestions,
        input.intakeAnswers,
    );
    const version = await liveSkeletonOrThrow(
        ctx.db,
        scenarioRow.id,
        input.kind,
    );
    const profile = await currentProfileOrThrow(ctx.db, ctx.child);
    return { scenarioRow, version, profile, answers };
}

/**
 * The Blueprint from pinned inputs (E17.5). Pure underneath: no model call,
 * so correcting one costs nothing (17.6). An unsatisfiable Skeleton is the
 * Guardian's problem to fix now, surfaced as BAD_REQUEST.
 */
function renderBlueprint(input: {
    scenarioRow: ScenarioRow;
    version: SkeletonVersionRow;
    profile: ProfileVersionRow;
    answers: IntakeAnswers;
    mapping: StoryMapping;
    /**
     * What a composing agent wrote, when there is one (E17.5, revised).
     * Untrusted by the time it arrives — it has been through a browser —
     * so `buildBlueprint` re-checks every line against this Child's
     * Sensitivities and falls back to the authored line where one fails.
     */
    composed?: readonly ComposedBeat[];
}): Blueprint {
    try {
        return buildBlueprint({
            scenario: input.scenarioRow,
            skeleton: parseSkeleton(input.version.content),
            profile: engineProfileFrom(input.profile),
            questions: questionsOf(input.scenarioRow),
            intake: input.answers,
            mapping: input.mapping,
            composed: input.composed,
            sensitivities: input.profile.sensitivities,
        });
    } catch (error) {
        if (error instanceof EngineError) {
            throw new TRPCError({
                code: "BAD_REQUEST",
                message: error.message,
            });
        }
        throw error;
    }
}

/** The shelf as the Composer sees it: live Scenarios suited to the Age Band. */
async function liveCatalogueFor(db: Database, ageBand: string) {
    const rows = await db
        .select()
        .from(scenario)
        .where(isNotNull(scenario.liveAt));
    const suited = rows.filter((row) => row.ageBands.includes(ageBand));
    return suited.length > 0 ? suited : rows;
}

/**
 * Mapping (E17.2). The model ranks the catalogue; `resolveMapping` decides.
 * The slug is an enum of the catalogue at the schema level, so an invented
 * Scenario cannot even be expressed (ADR 0006).
 */
const MAPPING_SYSTEM =
    "You match what a parent wrote about their child to the catalogue Scenario it belongs to. " +
    "You only choose from the Scenarios listed; you never invent one. " +
    "Rank up to three, best first, each with a confidence from 0 to 1 that it is the right Scenario for this situation.";

function mappingPrompt(
    catalogue: readonly (MappableScenario & { blurb: string })[],
    situation: string,
): string {
    return [
        "Candidate Scenarios:",
        ...catalogue.map((row) => `- ${row.slug}: ${row.title} — ${row.blurb}`),
        "",
        "What the parent wrote:",
        situation,
    ].join("\n");
}

/**
 * Intake pre-fill (E17.4): what the Situation already answers. The model
 * proposes against the Scenario's authored questions; `acceptPrefill` keeps
 * only what would pass Intake validation. A Guardian is never asked for
 * something they just typed.
 */
const PREFILL_SYSTEM =
    "You read what a parent wrote about their child and answer the listed questions only where the text clearly answers them. " +
    "Never guess or infer beyond the text. A question the text does not answer is null.";

function prefillPrompt(
    questions: readonly IntakeQuestion[],
    situation: string,
): string {
    const lines = questions.map((question) => {
        const kind =
            question.type === "select"
                ? `one of: ${(question.options ?? []).join(", ")}`
                : question.type === "date"
                  ? "a date, YYYY-MM-DD"
                  : question.type === "boolean"
                    ? "yes or no"
                    : "a short text";
        return `- ${question.key} (${kind}): ${question.label}`;
    });
    return [
        "Questions the Scenario asks:",
        ...lines,
        "",
        "What the parent wrote:",
        situation,
    ].join("\n");
}

async function extractPrefill(
    ctx: Context,
    scenarioRow: ScenarioRow,
    situation: string,
): Promise<IntakeAnswers> {
    const questions = questionsOf(scenarioRow);
    if (questions.length === 0) return {};
    const { value } = await ctx.ai.text.generate(
        {
            role: "text.bulk",
            schema: prefillSchemaFor(questions),
            system: PREFILL_SYSTEM,
            prompt: prefillPrompt(questions, situation),
        },
        { requestId: ctx.requestId },
    );
    return acceptPrefill(questions, value as Record<string, unknown>);
}

export const storyRouter = router({
    /**
     * The Composer's front door (E17.1–17.4, 17.8).
     *
     * Order is the compensating control for opening the door (17.3, 18.7):
     * Crisis Routing and input moderation run on the raw Situation BEFORE
     * Mapping and before anything is stored. A routed Situation never
     * reaches a Skeleton — the resources are the whole answer. Then the
     * Situation is mapped to a live Scenario at a confidence; below the
     * threshold the nearest two are offered and the verbatim text is kept
     * as a content-ops signal with no Child reference (17.8). Finally the
     * mapped Scenario's questions are pre-filled from the text (17.4).
     *
     * Stateless on the Story side: nothing is created until `start`, so the
     * Blueprint can be corrected as often as needed without a row to clean
     * up and without a Credit (17.6).
     */
    compose: childProcedure
        .input(z.object({ situation: situationSchema }))
        .mutation(async ({ ctx, input }) => {
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            // One audit row per Mapping (12.9), which is also what the
            // "mapped at acceptable confidence" metric (§10) is read from.
            const audit = (
                outcome: "succeeded" | "refused",
                outputs: unknown,
            ) =>
                recordGenerationEvent(ctx.db, {
                    requestId: ctx.requestId,
                    childId: ctx.child.id,
                    kind: "mapping",
                    inputs: { situation: input.situation },
                    outputs,
                    outcome,
                });

            const gate = await preGenerationGate(
                ctx.ai,
                {
                    intakeText: input.situation,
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

            const catalogue = await liveCatalogueFor(ctx.db, profile.ageBand);
            if (catalogue.length === 0) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "The shelf is empty: there is no Scenario to map to",
                });
            }
            const slugs = catalogue.map((row) => row.slug) as [
                string,
                ...string[],
            ];
            const { value: verdict } = await ctx.ai.text.generate(
                {
                    role: "text.bulk",
                    schema: z.object({
                        candidates: z
                            .array(
                                z.object({
                                    slug: z.enum(slugs),
                                    confidence: z.number().min(0).max(1),
                                }),
                            )
                            .min(1)
                            .max(3),
                    }),
                    system: MAPPING_SYSTEM,
                    prompt: mappingPrompt(catalogue, input.situation),
                },
                { requestId: ctx.requestId },
            );
            // Nothing usable from the model still offers the nearest shelf
            // rather than nothing (17.8): the first live Scenario, at zero.
            const resolved = resolveMapping(
                mappingVerdictSchema.parse(verdict),
                catalogue,
            ) ?? {
                confident: false,
                best: { ...catalogue[0]!, confidence: 0 },
                alternatives: catalogue
                    .slice(1, 3)
                    .map((row) => ({ ...row, confidence: 0 })),
            };

            if (!resolved.confident) {
                await ctx.db.insert(situationSignal).values({
                    situationText: input.situation,
                    ageBand: profile.ageBand,
                    nearestSlug: resolved.best.slug,
                    confidence: resolved.best.confidence,
                });
            }
            await audit("succeeded", {
                slug: resolved.best.slug,
                confidence: resolved.best.confidence,
                confident: resolved.confident,
            });

            const best = catalogue.find((row) => row.id === resolved.best.id)!;
            const prefill = await extractPrefill(ctx, best, input.situation);
            const byId = new Map(catalogue.map((row) => [row.id, row]));
            return {
                outcome: "mapped" as const,
                confident: resolved.confident,
                confidence: resolved.best.confidence,
                scenario: { ...best, safety: sensitiveScenarioNotice(best) },
                alternatives: resolved.alternatives.map((entry) => {
                    const row = byId.get(entry.id)!;
                    return {
                        id: row.id,
                        slug: row.slug,
                        category: row.category,
                        title: row.title,
                        blurb: row.blurb,
                        ageBands: row.ageBands,
                        sensitive: row.sensitive,
                        confidence: entry.confidence,
                    };
                }),
                prefill,
                mapping: {
                    source: "composer",
                    scenarioId: best.id,
                    slug: best.slug,
                    confidence: resolved.best.confidence,
                    overridden: false,
                    proposedSlug: best.slug,
                } satisfies StoryMapping,
            };
        }),

    /**
     * The Conversation (E17.1, revised): the Composer as a conversation.
     *
     * A Guardian says what is going on and the product asks back, one short
     * question at a time, until it knows which Scenario this is and has the
     * answers its Intake needs. There is no cover to pick and no form to
     * fill: the shelf is now the fallback for a conversation that cannot
     * land, not the front door.
     *
     * ADR 0006 is untouched, and the schema is where that is enforced:
     * `conversationSchemaFor` makes `slug` an enum of the live catalogue and
     * types every answer by its authored question, so the agent can neither
     * invent a Scenario nor answer a select in words the Scenario does not
     * use. `decideConversation` applies the same threshold Mapping applies.
     * The agent asks; it never authors.
     *
     * Stateless, like `compose`: the browser carries the transcript and what
     * has been heard so far, and nothing is created until `start`. The
     * answers the client sends back are untrusted and re-validated here
     * against the authored questions, and again at `start`.
     *
     * The gate runs on **every** Guardian turn, not just the first (17.3,
     * 18.7). Opening the door to a conversation widens the input surface
     * once per turn, so the compensating control runs once per turn too.
     */
    converse: childProcedure
        .input(
            z.object({
                transcript: conversationTranscriptSchema,
                /** The Scenario the last turn was leading towards, if any. */
                leadingSlug: z.string().min(1).nullish(),
                /** What has been heard so far. Untrusted; re-validated here. */
                answers: z.record(z.string(), z.unknown()).default({}),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const profile = await currentProfileOrThrow(ctx.db, ctx.child);
            const said = guardianTurns(input.transcript);
            const latest = said.at(-1);
            if (!latest) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message:
                        "The conversation has nothing from the Guardian in it",
                });
            }

            const audit = (
                outcome: "succeeded" | "refused",
                outputs: unknown,
            ) =>
                recordGenerationEvent(ctx.db, {
                    requestId: ctx.requestId,
                    childId: ctx.child.id,
                    kind: "conversation",
                    inputs: {
                        turn: said.length,
                        latest: latest.text,
                        situation: situationFrom(input.transcript),
                    },
                    outputs,
                    outcome,
                });

            // Crisis Routing and moderation, on this turn's words, before the
            // turn reaches a Scenario or is stored anywhere.
            const gate = await preGenerationGate(
                ctx.ai,
                {
                    intakeText: latest.text,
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

            const catalogue = await liveCatalogueFor(ctx.db, profile.ageBand);
            if (catalogue.length === 0) {
                throw new TRPCError({
                    code: "PRECONDITION_FAILED",
                    message:
                        "The shelf is empty: there is no Scenario to map to",
                });
            }
            const slugs = catalogue.map((row) => row.slug);

            // The questions in play are the leading Scenario's. On the first
            // turn there is no lead yet, so the agent asks what it needs to
            // tell the Scenarios apart instead.
            const leadingRow = input.leadingSlug
                ? (catalogue.find((row) => row.slug === input.leadingSlug) ??
                  null)
                : null;
            const leadingQuestions = leadingRow ? questionsOf(leadingRow) : [];
            const carried = acceptHeard(leadingQuestions, input.answers);

            const { value: raw } = await ctx.ai.text.generate(
                {
                    role: "text.bulk",
                    schema: conversationSchemaFor(slugs, leadingQuestions),
                    system: CONVERSATION_SYSTEM,
                    prompt: conversationPrompt({
                        child: {
                            name: profile.name,
                            ageBand: profile.ageBand,
                            pronouns: profile.pronouns,
                        },
                        catalogue,
                        questions: leadingQuestions,
                        answers: carried,
                        transcript: input.transcript,
                    }),
                },
                { requestId: ctx.requestId },
            );
            const verdict = conversationVerdictSchema.parse(raw);

            /**
             * The Scenario this turn settles on — resolved exactly as Mapping
             * resolves one, by the same threshold, from a slug the schema
             * already constrained to the catalogue (ADR 0006).
             */
            const resolved = resolveMapping(verdict, catalogue);
            const settledRow = resolved
                ? (catalogue.find((row) => row.id === resolved.best.id) ?? null)
                : null;
            const settledQuestions = settledRow ? questionsOf(settledRow) : [];

            /**
             * When the turn settles somewhere other than the Scenario whose
             * questions were in play, the answers the agent just gave were
             * typed against the wrong contract — so what is known is re-read
             * from the whole Situation against the right one, the same way
             * `prefill` does for a Guardian who overrides the Composer.
             */
            const changed =
                settledRow !== null && settledRow.slug !== input.leadingSlug;
            const answers = changed
                ? await extractPrefill(
                      ctx,
                      settledRow,
                      situationFrom(input.transcript),
                  )
                : {
                      ...carried,
                      ...acceptHeard(settledQuestions, verdict.answers),
                  };

            const decision = decideConversation({
                resolved,
                catalogue,
                questions: settledQuestions,
                answers,
                reply: verdict.reply,
                guardianTurnCount: said.length,
            });

            // A conversation that ran its budget without landing is the same
            // signal an uncertain Mapping is (17.8): the catalogue has a gap,
            // recorded verbatim with no Child reference.
            if (decision.kind === "stuck") {
                await ctx.db.insert(situationSignal).values({
                    situationText: situationFrom(input.transcript),
                    ageBand: profile.ageBand,
                    nearestSlug: decision.best.slug,
                    confidence: decision.best.confidence,
                });
            }

            await audit("succeeded", {
                kind: decision.kind,
                slug: settledRow?.slug ?? null,
                confidence: resolved?.best.confidence ?? null,
                turn: said.length,
            });

            const detailOf = (row: ScenarioRow) => ({
                ...row,
                safety: sensitiveScenarioNotice(row),
            });

            if (decision.kind === "ready" && settledRow) {
                return {
                    outcome: "ready" as const,
                    reply: decision.reply,
                    scenario: detailOf(settledRow),
                    answers: decision.answers,
                    mapping: decision.mapping,
                };
            }

            if (decision.kind === "stuck") {
                const byId = new Map(catalogue.map((row) => [row.id, row]));
                return {
                    outcome: "stuck" as const,
                    reply: decision.reply,
                    answers: decision.answers,
                    best: detailOf(byId.get(decision.best.id)!),
                    alternatives: decision.alternatives.map((entry) => {
                        const row = byId.get(entry.id)!;
                        return {
                            id: row.id,
                            slug: row.slug,
                            category: row.category,
                            title: row.title,
                            blurb: row.blurb,
                            ageBands: row.ageBands,
                            sensitive: row.sensitive,
                            confidence: entry.confidence,
                        };
                    }),
                };
            }

            return {
                outcome: "asking" as const,
                reply: decision.reply,
                leadingSlug: settledRow?.slug ?? null,
                answers: decision.answers,
                outstanding:
                    decision.kind === "asking" ? decision.outstanding : [],
                turnsLeft: decision.kind === "asking" ? decision.turnsLeft : 0,
            };
        }),

    /**
     * Pre-fill alone (E17.4), for when a Guardian chooses a different
     * Scenario than the Composer proposed: the same Situation, read against
     * the new Scenario's questions. Crisis Routing is pure and re-run here
     * for free; moderation ran at `compose`, and the Story's whole input is
     * gated again at `generate`.
     */
    prefill: childProcedure
        .input(
            z.object({
                scenarioId: z.string().min(1),
                situation: situationSchema,
            }),
        )
        .mutation(async ({ ctx, input }) => {
            if (detectCrisis(input.situation).crisis) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message:
                        "This Situation was routed to resources, not a Story",
                });
            }
            const scenarioRow = await getScenarioOrThrow(
                ctx.db,
                input.scenarioId,
            );
            return {
                prefill: await extractPrefill(
                    ctx,
                    scenarioRow,
                    input.situation,
                ),
            };
        }),

    /**
     * The Blueprint before any Story exists (E17.5, 17.6): the plan for these
     * exact inputs — Scenario, kind, answers, the Child's current Profile
     * Version — over the pinned Skeleton's Beats, in their order.
     *
     * A query, because it changes nothing and costs no model call: a Guardian
     * corrects an answer, a family word or who is in it and asks again as
     * often as they like without spending a Credit. The *composed* lines are
     * passed in rather than written here, by `plan`, which is the one call
     * that costs anything — so correcting an answer re-renders a composed
     * Blueprint for free, and only asking the agent to think again pays.
     */
    blueprint: childProcedure
        .input(
            z.object({
                scenarioId: z.string().min(1),
                kind: skeletonKindSchema,
                intakeAnswers: z.record(z.string(), z.unknown()),
                mapping: storyMappingSchema.optional(),
                /** What `plan` wrote, carried by the browser. Re-checked here. */
                composed: compositionSchema.optional(),
            }),
        )
        .query(async ({ ctx, input }) => {
            if (
                input.mapping &&
                input.mapping.scenarioId !== input.scenarioId
            ) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "The Mapping names a different Scenario",
                });
            }
            const { scenarioRow, version, profile, answers } =
                await resolveStoryInputs(ctx, input);
            return {
                blueprint: renderBlueprint({
                    scenarioRow,
                    version,
                    profile,
                    answers,
                    mapping: input.mapping ?? catalogueMapping(scenarioRow),
                    composed: input.composed,
                }),
                safety: sensitiveScenarioNotice(scenarioRow),
            };
        }),

    /**
     * Composing the Blueprint (E17.5, revised): the agentic half of the
     * front door.
     *
     * The Conversation settles *which* Scenario this is. This writes what
     * the book will actually do for this Child — one plan line per Beat,
     * from the Guardian's own words — and that is what they confirm. It is
     * also what steers generation, so the plan they correct is the book they
     * get, not a caption about it.
     *
     * A mutation because it costs a model call. It is still not a Credit:
     * nothing is created, and `blueprint` re-renders the result for free
     * every time an answer, a family word or the Cast changes. Only asking
     * the agent to think again comes back here.
     *
     * ADR 0006 holds throughout. The Scenario is already resolved and is not
     * revisited; `compositionSchemaFor` keys the output to the pinned
     * Skeleton's own Beat ids, one line each, so a Beat cannot be invented,
     * dropped or reordered; `acceptComposed` re-checks every line against
     * this Child's Sensitivities and Crisis Routing, and any line that fails
     * is replaced by the authored one. A composition that fails entirely is
     * the Blueprint as it was before composition existed — never an error a
     * Guardian has to read.
     *
     * A revision carries a Guardian's own words, so it is gated exactly as a
     * Conversation turn is, before it reaches the agent.
     */
    plan: childProcedure
        .input(
            z.object({
                scenarioId: z.string().min(1),
                kind: skeletonKindSchema,
                intakeAnswers: z.record(z.string(), z.unknown()),
                mapping: storyMappingSchema.optional(),
                /** The Conversation that got here, when there was one. */
                transcript: conversationTranscriptSchema.optional(),
                /** The Situation, for a template Blueprint with no transcript. */
                situation: situationSchema.optional(),
                /** A correction of a Blueprint the Guardian has already read. */
                revision: z
                    .object({
                        instruction: revisionSchema,
                        current: compositionSchema,
                    })
                    .optional(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            if (
                input.mapping &&
                input.mapping.scenarioId !== input.scenarioId
            ) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "The Mapping names a different Scenario",
                });
            }

            const { scenarioRow, version, profile, answers } =
                await resolveStoryInputs(ctx, input);
            const mapping = input.mapping ?? catalogueMapping(scenarioRow);
            const engineProfile = engineProfileFrom(profile);
            const skeleton = parseSkeleton(version.content);

            const audit = (
                outcome: "succeeded" | "refused" | "failed",
                outputs: unknown,
            ) =>
                recordGenerationEvent(ctx.db, {
                    requestId: ctx.requestId,
                    childId: ctx.child.id,
                    kind: "blueprint",
                    skeletonVersionId: version.id,
                    inputs: {
                        slug: scenarioRow.slug,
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
                        scenario: { sensitive: scenarioRow.sensitive },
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

            // The arc as it reads without an agent: both the fallback for
            // every line and what the agent is asked to rewrite.
            let arc: Array<{ beatId: string; label: string; authored: string }>;
            try {
                arc = authoredArc({
                    skeleton,
                    profile: engineProfile,
                    intake: answers,
                });
            } catch (error) {
                if (error instanceof EngineError) {
                    throw new TRPCError({
                        code: "BAD_REQUEST",
                        message: error.message,
                    });
                }
                throw error;
            }

            let composed: ComposedBeat[] = [];
            try {
                const { value } = await ctx.ai.text.generate(
                    {
                        role: "text.bulk",
                        schema: compositionSchemaFor(
                            arc.map((step) => step.beatId),
                        ),
                        system: COMPOSE_SYSTEM,
                        prompt: composePrompt({
                            child: {
                                name: profile.name,
                                ageBand: profile.ageBand,
                                pronouns: profile.pronouns,
                                cast: castFromProfile(engineProfile),
                            },
                            scenario: scenarioRow,
                            arc,
                            transcript: input.transcript,
                            situation: input.situation,
                            questions: questionsOf(scenarioRow),
                            answers,
                            revision: input.revision,
                        }),
                    },
                    { requestId: ctx.requestId },
                );
                composed = (value as { beats: ComposedBeat[] }).beats;
            } catch (error) {
                /**
                 * A Blueprint that could not be composed is still a
                 * Blueprint: the authored arc is what every Story had until
                 * now. Failing the whole screen over the agent would make
                 * the front door less reliable than the shelf it replaced.
                 */
                await audit("failed", {
                    error: error instanceof Error ? error.message : "unknown",
                });
                composed = [];
            }

            const blueprint = renderBlueprint({
                scenarioRow,
                version,
                profile,
                answers,
                mapping,
                composed,
            });

            await audit("succeeded", {
                composed: blueprint.composed,
                rejected: blueprint.rejected,
                arc: blueprint.arc,
            });

            return {
                blueprint,
                safety: sensitiveScenarioNotice(scenarioRow),
                /**
                 * Only the lines that survived. The browser carries these
                 * back to `blueprint` and `start`, so what it holds is
                 * always what was shown — never a line already refused.
                 */
                composed: blueprint.arc
                    .filter((step) => step.source === "composed")
                    .map((step) => ({ beatId: step.beatId, line: step.line })),
            };
        }),

    /**
     * Creates a Story in `draft`: validates the Intake answers against the
     * Scenario's questions, resolves the live Skeleton version of the asked
     * kind, pins the Child's current Profile Version, and dry-runs the page
     * plan so an unsatisfiable Skeleton fails here, not mid-generation.
     * Records the Situation verbatim and how the Scenario was reached
     * (E17.1, 17.2); a catalogue tap records exactly that.
     *
     * The confirmed Blueprint is frozen here rather than at `generate`
     * (E17.5, revised), because once a plan is composed it is no longer a
     * function of the pinned inputs — re-deriving it later would quietly
     * give the Child a different book from the one the Guardian confirmed.
     * Every composed line is re-checked against this Child's Sensitivities
     * on the way in, by `renderBlueprint`.
     */
    start: childProcedure
        .input(
            z.object({
                scenarioId: z.string().min(1),
                kind: skeletonKindSchema,
                intakeAnswers: z.record(z.string(), z.unknown()),
                situation: situationSchema.optional(),
                mapping: storyMappingSchema.optional(),
                /** The composed plan the Guardian confirmed, if any. */
                composed: compositionSchema.optional(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            if (
                input.mapping &&
                input.mapping.scenarioId !== input.scenarioId
            ) {
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "The Mapping names a different Scenario",
                });
            }
            const { scenarioRow, version, profile, answers } =
                await resolveStoryInputs(ctx, input);
            const mapping = input.mapping ?? catalogueMapping(scenarioRow);

            // What the Guardian confirmed, re-checked and frozen. Rendering
            // it also dry-runs the page plan, so an unsatisfiable Skeleton
            // fails here rather than mid-generation.
            const blueprint = renderBlueprint({
                scenarioRow,
                version,
                profile,
                answers,
                mapping,
                composed: input.composed,
            });

            try {
                buildPagePlan(
                    parseSkeleton(version.content),
                    engineProfileFrom(profile),
                    answers,
                    { steers: steersFrom(blueprint.arc) },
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
                    scenarioId: scenarioRow.id,
                    skeletonVersionId: version.id,
                    profileVersionId: profile.id,
                    intakeAnswers: answers,
                    situationText: input.situation ?? null,
                    mapping,
                    blueprint,
                })
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return row;
        }),

    /** An answer change is allowed only before generation starts (S3). */
    updateIntakeAnswers: childProcedure
        .input(
            z.object({
                storyId: z.string().min(1),
                intakeAnswers: z.record(z.string(), z.unknown()),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const existing = await getStoryOrThrow(
                ctx.db,
                input.storyId,
                ctx.child.id,
            );
            if (existing.status !== "draft") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message:
                        "Intake answers can only change before generation starts",
                });
            }
            const [scenarioRow] = await ctx.db
                .select({ intakeQuestions: scenario.intakeQuestions })
                .from(scenario)
                .where(eq(scenario.id, existing.scenarioId))
                .limit(1);
            const answers = validateAnswersOrThrow(
                scenarioRow?.intakeQuestions,
                input.intakeAnswers,
            );
            const [row] = await ctx.db
                .update(story)
                .set({ intakeAnswers: answers })
                .where(eq(story.id, existing.id))
                .returning();
            if (!row) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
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

            // The Blueprint is frozen here (E17.5): rendered from the pinned
            // Skeleton version, Profile Version and answers, so it equals
            // what the Guardian confirmed. A resume keeps the one it has —
            // the inputs have not changed, and neither may the record.
            let blueprint = existing.blueprint;
            if (!blueprint) {
                const [scenarioRow] = await ctx.db
                    .select()
                    .from(scenario)
                    .where(eq(scenario.id, existing.scenarioId))
                    .limit(1);
                const [version] = await ctx.db
                    .select()
                    .from(skeletonVersion)
                    .where(eq(skeletonVersion.id, existing.skeletonVersionId))
                    .limit(1);
                const [profile] = await ctx.db
                    .select()
                    .from(profileVersion)
                    .where(eq(profileVersion.id, existing.profileVersionId))
                    .limit(1);
                if (!scenarioRow || !version || !profile) {
                    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
                }
                blueprint = renderBlueprint({
                    scenarioRow,
                    version,
                    profile,
                    answers: existing.intakeAnswers as IntakeAnswers,
                    mapping: existing.mapping ?? catalogueMapping(scenarioRow),
                });
            }

            const [updated] = await ctx.db
                .update(story)
                .set({
                    status: "generating",
                    failureReason: null,
                    failureCode: null,
                    blueprint,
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

            const [version] = await ctx.db
                .select()
                .from(skeletonVersion)
                .where(eq(skeletonVersion.id, existing.skeletonVersionId))
                .limit(1);
            const [profile] = await ctx.db
                .select()
                .from(profileVersion)
                .where(eq(profileVersion.id, existing.profileVersionId))
                .limit(1);
            if (!version || !profile) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }

            // The identical deterministic plan the job built (S4): the pinned
            // Skeleton and Profile Version guarantee the same planned Page.
            const engineProfile = engineProfileFrom(profile);
            const plan = buildPagePlan(
                parseSkeleton(version.content),
                engineProfile,
                existing.intakeAnswers as IntakeAnswers,
            );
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
