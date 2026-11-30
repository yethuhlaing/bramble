import type { Ai } from "@bramble/ai";
import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import type { Email } from "@bramble/email";
import type { Storage } from "@bramble/storage";
import { page, scenario, story } from "@bramble/db/schema/story";
import {
    NonRetriableError,
    fanOut,
    type EventPayload,
    type StepRunner,
} from "@bramble/jobs";
import {
    arcSteers,
    authoredText,
    buildPagePlan,
    checkReadingLevel,
    childDisplayName,
    parseSkeleton,
    renderPageText,
    skeletonFromArc,
    steersFrom,
    type StoryContext,
    type EngineProfile,
    type IntakeAnswers,
    type PagePlan,
    type ParentLetter,
    type Sensitivities,
    type Skeleton,
} from "@bramble/story";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { describeFailure, GuardianFacingError, logFailure } from "../failure";
import { widenSensitivities } from "../household";
import { notifyStoryReady } from "../notify";
import {
    recordGenerationEvent,
    type GenerationOutcome,
} from "../generation-events";
import {
    postGenerationGate,
    preGenerationGate,
    type PreGenerationResult,
} from "../safety";
import { generateCover, illustratePage } from "./illustrateStory";

/** Job progress outlives the run by enough margin for a client to reconnect. */
const PROGRESS_TTL_SECONDS = 60 * 60;

/**
 * How many times one Page's text may be asked for before a Reading Level
 * violation fails the Story. Small: each attempt is a paid model call, and a
 * level the model cannot hit in three tries will not be hit in ten.
 */
const READING_LEVEL_ATTEMPTS = 3;

/**
 * The structured half of a progress event (`ProgressEvent.data`).
 *
 * The Guardian watches the Story being made page by page, so progress has to
 * say *which* Pages are done, not just how far along the job is. Every event
 * carries the whole picture rather than a delta: the Pages fan out and
 * finish out of order, and a client that connects late is handed only the
 * latest snapshot, so a cumulative payload is the only one it can draw from.
 */
export type StoryProgressData = {
    /** Total Pages this Story will have, known once the plan is built. */
    pageCount: number;
    /** Page numbers whose text is written, ascending. */
    written: number[];
    /** Page numbers whose illustration is painted, ascending. */
    illustrated: number[];
    /** Whether the Cover is painted. */
    cover: boolean;
};

/** What the job needs. Injected, so the fake runner exercises this code. */
export type GenerateStoryServices = {
    db: Database;
    ai: Ai;
    cache: Cache;
    storage: Storage;
    /**
     * Outbound mail (W8), and where its links point. Optional so a caller
     * that has no interest in notifying anyone — a test, a backfill — does
     * not have to construct a sender to run the job.
     */
    notify?: { email: Email; baseUrl: string } | undefined;
};

/**
 * The Story generation job (S4).
 *
 * The engine (pure, @bramble/story) owns the plan: Beat order, Variant
 * choice, variable interpolation. One Page's text is one model call and one
 * step, per F4's granularity rule; progress is published per step under the
 * Story id, so the Guardian's SSE stream never appears stalled.
 *
 * A failure marks the Story `failed` with a Guardian-facing reason and a
 * terminal progress event, and the job returns normally: the failure is a
 * recorded outcome, not an unhandled crash. Nothing is charged — no charge
 * logic exists yet.
 */
export async function runGenerateStory(
    services: GenerateStoryServices,
    payload: EventPayload<"story/generate">,
    runnerStep: StepRunner,
    concurrency: number,
): Promise<{ storyId: string; status: "ready_for_review" | "failed" }> {
    const { db, ai, cache } = services;
    const { storyId, requestId } = payload;

    /**
     * Every step, with the pointless retries taken out.
     *
     * A thrown step is retried five times with growing backoff. For a busy
     * provider that is the right answer; for a safety refusal, a Reading
     * Level the model keeps missing, or a bug, it buys the same no five
     * times over while a Guardian watches a spinner for minutes. So a
     * failure nothing can fix stops the run on the first attempt, and only
     * a genuinely transient one is handed back for the runner to retry.
     */
    const step: StepRunner = {
        run: (id, handler) =>
            runnerStep.run(id, async () => {
                try {
                    return await handler();
                } catch (error) {
                    if (describeFailure(error).retryable) throw error;
                    if (error instanceof NonRetriableError) throw error;
                    throw new NonRetriableError(describeFailure(error).detail, {
                        cause: error,
                    });
                }
            }),
    };

    type Loaded = {
        /**
         * The authored Skeleton this Story pinned, or the one `skeletonFromArc`
         * makes of its composed Arc (ADR 0009). Either way the engine plans
         * it the same way and never learns which it was.
         */
        skeleton: Skeleton;
        profile: EngineProfile;
        intake: IntakeAnswers;
        /** What the Guardian typed into the Composer (E17.1), if anything. */
        situation: string | null;
        childId: string;
        /** Null for a composed Story: its Arc is pinned in the Blueprint. */
        skeletonVersionId: string | null;
        scenarioSensitive: boolean;
        scenarioTitle: string;
        /** The book a composed page belongs to. Absent for an authored one. */
        context: StoryContext | undefined;
        sensitivities: Sensitivities;
        /**
         * The confirmed Blueprint's composed lines, by Beat id (E17.5,
         * revised): what each Page does for this Child, as the Guardian
         * read and confirmed it. Empty when the Blueprint was never
         * composed, which plans exactly as it did before composition.
         */
        steers: Record<string, string>;
        /** The Child's name with its pronunciation, for the Parent Letter. */
        displayName: string;
        /**
         * What a previous run already produced. A failed Story keeps every
         * Page it managed, so resuming generates the gaps and leaves the
         * rest — including any Guardian edit — exactly as it is.
         */
        donePageNumbers: number[];
        illustratedPageNumbers: number[];
        hasTitle: boolean;
        hasParentLetter: boolean;
        hasCover: boolean;
        /**
         * How many Pages the plan will have. Computed inside the load step so
         * the very first progress event can already size the Story; the plan
         * itself is rebuilt outside, identically, from the same pinned inputs.
         */
        pageCount: number;
    };
    let loaded: Loaded | undefined;

    /** One audit row per generation, success or failure (S15). */
    const audit = (outcome: GenerationOutcome, outputs?: unknown) =>
        loaded
            ? recordGenerationEvent(db, {
                  requestId,
                  childId: loaded.childId,
                  kind: "story",
                  skeletonVersionId: loaded.skeletonVersionId,
                  inputs: { storyId, intakeAnswers: loaded.intake },
                  outputs,
                  outcome,
              })
            : Promise.resolve(null);

    try {
        loaded = (await step.run("load", async () => {
            const row = await db.query.story.findFirst({
                where: { id: storyId },
                with: { skeletonVersion: true, profileVersion: true },
            });
            if (!row || !row.profileVersion) {
                throw new Error(`Story ${storyId} not found`);
            }
            const existingPages = await db
                .select({ pageNumber: page.pageNumber, artKey: page.artKey })
                .from(page)
                .where(eq(page.storyId, storyId));
            /**
             * The Template this began from, if any. Only its `sensitive`
             * flag is load-bearing, and only for a Story that began from a
             * Template at all: a composed Story (ADR 0009) has no catalogue
             * entry to inherit a sensitivity from, so the Guardian's own
             * words are what the pre-generation gate reads.
             */
            const [scenarioRow] = row.scenarioId
                ? await db
                      .select({
                          sensitive: scenario.sensitive,
                          title: scenario.title,
                      })
                      .from(scenario)
                      .where(eq(scenario.id, row.scenarioId))
                      .limit(1)
                : [];
            const loadedProfile = {
                name: row.profileVersion.name,
                pronouns: row.profileVersion.pronouns,
                ageBand: row.profileVersion.ageBand,
                readingLevel: row.profileVersion.readingLevel,
                familyStructure: row.profileVersion.familyStructure,
                worldDetails: row.profileVersion.worldDetails,
                lexicon: row.profileVersion.lexicon,
            } as EngineProfile;
            /**
             * Where this Story's arc comes from.
             *
             * A composed Story (ADR 0009) has no Skeleton version to pin:
             * its Arc was written for this Child and frozen in the Blueprint
             * at `start`, so the Blueprint *is* the pinned input, and
             * `skeletonFromArc` turns it back into the Skeleton the engine
             * already knows how to plan. A Story made before ADR 0009 still
             * has its authored Skeleton and is generated exactly as it was.
             */
            const arc = row.blueprint?.arc ?? [];
            const composedStory = row.skeletonVersionId === null;
            if (composedStory && arc.length === 0) {
                throw new NonRetriableError(
                    `Story ${storyId} has no confirmed plan to generate from`,
                );
            }
            const skeleton = composedStory
                ? skeletonFromArc(
                      arc.map((step) => ({
                          id: step.beatId,
                          label: step.label,
                          line: step.line,
                      })),
                      row.blueprint?.kind === "full" ? "full" : "short",
                  )
                : parseSkeleton(row.skeletonVersion!.content);

            /**
             * A composed page has no authored template, so every line is its
             * steer — including one that fell back, which would otherwise
             * leave that page with nothing to be written from. A Story made
             * before ADR 0009 keeps the old rule: only the lines an agent
             * actually wrote steer anything, because the rest are already
             * the page's own text.
             */
            const steers = composedStory ? arcSteers(arc) : steersFrom(arc);

            // The plan is pure and deterministic, so building it here costs
            // nothing and lets the first progress event carry the Story's
            // size — the Guardian sees six empty Pages, not an empty screen.
            const pageCount = buildPagePlan(
                skeleton,
                loadedProfile,
                row.intakeAnswers as IntakeAnswers,
                { steers },
            ).pages.length;
            const written = existingPages.map((p) => p.pageNumber);
            const illustrated = existingPages
                .filter((p) => p.artKey !== null)
                .map((p) => p.pageNumber);
            await cache.publishProgress(
                storyId,
                {
                    state: "started",
                    ratio: 0,
                    terminal: false,
                    data: {
                        pageCount,
                        written: [...written].sort((a, b) => a - b),
                        illustrated: [...illustrated].sort((a, b) => a - b),
                        cover: row.coverKey !== null,
                    } satisfies StoryProgressData,
                },
                PROGRESS_TTL_SECONDS,
            );
            return {
                skeleton,
                pageCount,
                profile: loadedProfile,
                intake: row.intakeAnswers as IntakeAnswers,
                situation: row.situationText,
                childId: row.childId,
                skeletonVersionId: row.skeletonVersionId,
                scenarioSensitive: scenarioRow?.sensitive ?? false,
                scenarioTitle: row.blueprint?.title ?? scenarioRow?.title ?? "",
                /**
                 * What a composed page is written from besides its own line:
                 * the book it belongs to. The authored templates used to
                 * carry the continuity between pages; with no authored text
                 * left, the whole plan goes into every page's prompt so page
                 * four follows page three instead of restarting the story.
                 */
                context: composedStory
                    ? ({
                          title:
                              row.blueprint?.title ??
                              `A story for ${row.profileVersion.name}`,
                          summary:
                              row.blueprint?.summary ??
                              row.brief?.summary ??
                              row.situationText ??
                              "",
                          cast: row.blueprint?.cast ?? [],
                          arc: arc.map((step) => ({
                              label: step.label,
                              line: step.line,
                          })),
                      } satisfies StoryContext)
                    : undefined,
                // ADR 0011: the household's standing avoid lists folded
                // into this Child's own, the same way the router does it.
                // A job has no session, so "whose household" is answered by
                // the Child's Guardians.
                sensitivities: await widenSensitivities(
                    db,
                    row.childId,
                    row.profileVersion.sensitivities,
                ),
                displayName: childDisplayName(
                    row.profileVersion.name,
                    row.profileVersion.namePronunciation,
                ),
                /**
                 * The confirmed Blueprint's composed lines, by Beat (E17.5,
                 * revised). Frozen on the Story at `start`, so what steers
                 * each Page here is exactly the plan the Guardian read.
                 * Empty for a Blueprint that was never composed, which
                 * plans every Page from its authored template alone.
                 */
                steers,
                donePageNumbers: written,
                illustratedPageNumbers: illustrated,
                hasTitle: row.title !== null && row.dedication !== null,
                hasParentLetter: row.parentLetter !== null,
                hasCover: row.coverKey !== null,
            };
        })) as Loaded;

        // S14 gate 1: before the first generation model call. A crisis halts
        // here with zero model calls; the reason is the surfaced failure.
        // The Situation was gated at the Composer (18.7) and is gated again
        // here with the answers: the Story is what generates, so the Story's
        // whole input is what the gate reads.
        const intakeText = [
            ...(loaded.situation ? [`situation: ${loaded.situation}`] : []),
            ...Object.entries(loaded.intake).map(
                ([key, value]) => `${key}: ${String(value)}`,
            ),
        ].join("\n");
        const gate = (await step.run("pre-gate", () =>
            preGenerationGate(
                ai,
                {
                    intakeText,
                    scenario: { sensitive: loaded!.scenarioSensitive },
                    improvised: false,
                },
                { requestId },
            ),
        )) as PreGenerationResult;
        if (!gate.ok) {
            throw new GateRejectedError(gate.reason);
        }

        // Pure and deterministic, so safe outside a step: every invocation
        // recomputes the identical plan from the pinned inputs.
        const plan: PagePlan = buildPagePlan(
            loaded.skeleton,
            loaded.profile,
            loaded.intake,
            { steers: loaded.steers, context: loaded.context },
        );

        // Progress counts every expensive unit: a text and an illustration
        // per Page, plus the Cover.
        const totalUnits = plan.pageCount * 2 + 1;

        const donePages = new Set(loaded.donePageNumbers);
        const illustratedPages = new Set(loaded.illustratedPageNumbers);
        let coverPainted = loaded.hasCover;

        /**
         * The whole picture, as of now. Cumulative rather than incremental
         * because a Guardian who opens the page late is handed one snapshot,
         * never the stream, and has to be able to draw the Story from it.
         */
        const units = (): StoryProgressData => ({
            pageCount: plan.pageCount,
            written: [...donePages].sort((a, b) => a - b),
            illustrated: [...illustratedPages].sort((a, b) => a - b),
            cover: coverPainted,
        });

        // One Page's text = one model call = one step.
        await fanOut(
            step,
            plan.pages,
            { concurrency, stepId: (p) => `page-${p.pageNumber}` },
            async (planned) => {
                // Already written by an earlier run, and possibly edited
                // since: generating it again would overwrite a Guardian.
                if (donePages.has(planned.pageNumber)) {
                    return planned.pageNumber;
                }
                const schema = z.object(
                    Object.fromEntries(
                        planned.slots.map((slot) => [
                            slot.name,
                            z.string().min(1),
                        ]),
                    ),
                );
                // S5: Reading Level is measured on the output, never assumed
                // from the template (ADR 0003). A violating draft is discarded
                // and asked for again with the rules it broke quoted back, because
                // one over-long sentence is a model slip, not a reason to lose the
                // Story. Only an exhausted budget fails, with the concrete rule.
                const level = loaded!.profile.readingLevel;
                let text = "";
                let violations: string[] = [];
                for (
                    let attempt = 1;
                    attempt <= READING_LEVEL_ATTEMPTS;
                    attempt += 1
                ) {
                    const { value } = await ai.text.generate(
                        {
                            role: "text.bulk",
                            schema,
                            prompt:
                                violations.length === 0
                                    ? planned.prompt
                                    : `${planned.prompt}\n\nYour previous attempt broke the reading level: ` +
                                      `${violations.join("; ")}. Rewrite it so every rule holds.`,
                        },
                        { requestId },
                    );
                    text = renderPageText(planned, value);
                    // Measured on what the model wrote, not on the rendered
                    // Page: the template around the slots is fixed and chosen
                    // by Age Band, so a cap it breaks repeats identically on
                    // every attempt and would lose the Story (ADR 0003).
                    const readingReport = checkReadingLevel(
                        authoredText(planned, value),
                        level,
                    );
                    if (readingReport.ok) {
                        violations = [];
                        break;
                    }
                    violations = readingReport.violations;
                }
                if (violations.length > 0) {
                    throw new ReadingLevelViolationError(level, violations);
                }
                // S14 gate 2: a not-ok output is discarded, never persisted.
                const verdict = await postGenerationGate(
                    ai,
                    { text, sensitivities: loaded!.sensitivities },
                    { requestId },
                );
                if (!verdict.ok) {
                    throw new GateRejectedError(verdict.reason);
                }
                await db.insert(page).values({
                    storyId,
                    pageNumber: planned.pageNumber,
                    beatId: planned.beatId,
                    variantId: planned.variantId,
                    text,
                });
                donePages.add(planned.pageNumber);
                await cache.publishProgress(
                    storyId,
                    {
                        state: "working",
                        ratio: planned.pageNumber / totalUnits,
                        message: `page ${planned.pageNumber} of ${plan.pageCount}`,
                        terminal: false,
                        data: units(),
                    },
                    PROGRESS_TTL_SECONDS,
                );
                return planned.pageNumber;
            },
        );

        // S6: title, dedication and the Parent Letter, generated after the
        // Pages without the Guardian being asked. They are stored on the
        // Story row, not on a Page, so a later Page regeneration (S10) can
        // never touch them or a Guardian's edits to them.
        await step.run("title-dedication", async () => {
            if (loaded!.hasTitle) return;
            const { value } = await ai.text.generate(
                {
                    role: "text.bulk",
                    schema: z.object({
                        title: z.string().min(1),
                        dedication: z.string().min(1),
                    }),
                    prompt:
                        `Write the title and the dedication for a storybook ` +
                        `for ${loaded!.displayName} about "${loaded!.scenarioTitle}". ` +
                        `The title is short and child-facing; the dedication ` +
                        `is one warm sentence to the child.`,
                },
                { requestId },
            );
            // S14 gate 2, exactly as for a Page: not-ok is never persisted.
            const verdict = await postGenerationGate(
                ai,
                {
                    text: `${value.title}\n${value.dedication}`,
                    sensitivities: loaded!.sensitivities,
                },
                { requestId },
            );
            if (!verdict.ok) {
                throw new GateRejectedError(verdict.reason);
            }
            await db
                .update(story)
                .set({ title: value.title, dedication: value.dedication })
                .where(eq(story.id, storyId));
        });

        await step.run("parent-letter", async () => {
            if (loaded!.hasParentLetter) return;
            const { value } = await ai.text.generate(
                {
                    role: "text.bulk",
                    schema: z.object({
                        whatItDoes: z.string().min(1),
                        howToUse: z.string().min(1),
                        promptOne: z.string().min(1),
                        promptTwo: z.string().min(1),
                        promptThree: z.string().min(1),
                    }),
                    prompt:
                        `Write the Parent Letter for the back of a storybook ` +
                        `about "${loaded!.scenarioTitle}": explain to the ` +
                        `Guardian what the story does for the child, how to ` +
                        `read and use it together, and give exactly three ` +
                        `conversation prompts for after the last page. ` +
                        `Where the letter names the child, write ` +
                        `${loaded!.displayName}.`,
                },
                { requestId },
            );
            const letter: ParentLetter = {
                whatItDoes: value.whatItDoes,
                howToUse: value.howToUse,
                conversationPrompts: [
                    value.promptOne,
                    value.promptTwo,
                    value.promptThree,
                ],
            };
            const verdict = await postGenerationGate(
                ai,
                {
                    text: [
                        letter.whatItDoes,
                        letter.howToUse,
                        ...letter.conversationPrompts,
                    ].join("\n"),
                    sensitivities: loaded!.sensitivities,
                },
                { requestId },
            );
            if (!verdict.ok) {
                throw new GateRejectedError(verdict.reason);
            }
            await db
                .update(story)
                .set({ parentLetter: letter })
                .where(eq(story.id, storyId));
        });

        // S8: one Page's illustration = one image call = one step, so a
        // single Page's art retries alone and S9's single-Page redo is just
        // `illustratePage` again. Likeness anchors (Character Sheet of the
        // pinned Profile Version + House Style) live inside `illustratePage`.
        await fanOut(
            step,
            plan.pages,
            { concurrency, stepId: (p) => `illustration-${p.pageNumber}` },
            async (planned) => {
                if (illustratedPages.has(planned.pageNumber)) return null;
                const { artKey } = await illustratePage(
                    services,
                    { storyId, pageNumber: planned.pageNumber },
                    { requestId },
                );
                illustratedPages.add(planned.pageNumber);
                await cache.publishProgress(
                    storyId,
                    {
                        state: "working",
                        ratio:
                            (plan.pageCount + planned.pageNumber) / totalUnits,
                        message: `illustration ${planned.pageNumber} of ${plan.pageCount}`,
                        terminal: false,
                        data: units(),
                    },
                    PROGRESS_TTL_SECONDS,
                );
                return artKey;
            },
        );

        // The Cover (title + Hero art) is its own step for the same reason.
        await step.run("cover", async () => {
            if (loaded!.hasCover) return;
            const { coverKey } = await generateCover(
                services,
                { storyId },
                { requestId },
            );
            coverPainted = true;
            await cache.publishProgress(
                storyId,
                {
                    state: "working",
                    ratio: (plan.pageCount * 2 + 1) / totalUnits,
                    message: "cover",
                    terminal: false,
                    data: units(),
                },
                PROGRESS_TTL_SECONDS,
            );
            return coverKey;
        });

        await step.run("finish", async () => {
            await db
                .update(story)
                .set({ status: "ready_for_review" })
                .where(eq(story.id, storyId));
            await audit("succeeded", { pageCount: plan.pageCount });
            await cache.publishProgress(
                storyId,
                {
                    state: "completed",
                    ratio: 1,
                    terminal: true,
                    data: units(),
                },
                PROGRESS_TTL_SECONDS,
            );
        });

        /**
         * W8: tell the Guardian, for the one who closed the laptop. Its own
         * step, after `finish`, and never inside it — the Story is already
         * ready at this point, and a retried step that re-sent the email
         * would be worse than one that never sent it. `notifyStoryReady`
         * swallows its own failures for the same reason.
         */
        if (services.notify) {
            const { email, baseUrl } = services.notify;
            await step.run("notify", () =>
                notifyStoryReady(
                    {
                        db,
                        email,
                        baseUrl,
                        onProblem: (detail) =>
                            logFailure(
                                "story/notify",
                                { requestId, storyId },
                                {
                                    reason: "The story is ready; the email about it was not sent.",
                                    code: "internal",
                                    retryable: false,
                                    detail,
                                },
                            ),
                    },
                    storyId,
                ),
            );
        }

        return { storyId, status: "ready_for_review" };
    } catch (error) {
        const refused = error instanceof GateRejectedError;
        // The Guardian gets `reason`; the provider's own words stay in the
        // log and the audit row, where they are the operator's problem.
        const failure = describeFailure(error);
        logFailure("story/generate", { requestId, storyId }, failure);

        await step.run("mark-failed", async () => {
            await db
                .update(story)
                .set({
                    status: "failed",
                    failureReason: failure.reason,
                    failureCode: failure.code,
                })
                .where(eq(story.id, storyId));
            await audit(refused ? "refused" : "failed", {
                code: failure.code,
                detail: failure.detail,
            });
            await cache.publishProgress(
                storyId,
                {
                    state: "failed",
                    ratio: null,
                    message: failure.reason,
                    terminal: true,
                },
                PROGRESS_TTL_SECONDS,
            );
        });
        return { storyId, status: "failed" };
    }
}

/** A safety gate said no: the outcome is "refused", not an error. */
class GateRejectedError extends GuardianFacingError {
    constructor(reason: string) {
        super(`Blocked by a safety gate: ${reason}`, "refused");
        this.name = "GateRejectedError";
    }
}

/**
 * Generated text broke the Reading Level's rules (S5). The message is the
 * Guardian-facing failure reason, so it names the level and each violation.
 */
class ReadingLevelViolationError extends GuardianFacingError {
    constructor(level: string, violations: string[]) {
        super(
            `Generated text violates the ${level} Reading Level: ${violations.join("; ")}`,
            "reading_level",
        );
        this.name = "ReadingLevelViolationError";
    }
}
