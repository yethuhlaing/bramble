import type { Ai } from "@bramble/ai";
import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import type { Email } from "@bramble/email";
import type { Storage } from "@bramble/storage";
import { page, scenario, story } from "@bramble/db/schema/story";
import {
    NonRetriableError,
    type EventPayload,
    type GenerationConcurrency,
    type StepRunner,
} from "@bramble/jobs";
import {
    arcSteers,
    buildPagePlan,
    childDisplayName,
    influenceLines,
    parentLetterPrompt,
    parseSkeleton,
    resolveStorySettings,
    sceneNoteSchema,
    skeletonFromArc,
    steersFrom,
    takeawayOf,
    WRITER_SYSTEM,
    type StoryContext,
    type EngineProfile,
    type IntakeAnswers,
    type PagePlan,
    type ParentLetter,
    type PlannedPage,
    type Sensitivities,
    type Skeleton,
    type StorySettings,
} from "@bramble/story";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { refundAllOn } from "../credits";
import { describeFailure, logFailure } from "../failure";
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
import {
    ensureMotionNote,
    generateCover,
    illustratePage,
} from "./illustrateStory";
import { pipeline } from "./pipeline";
import { GateRejectedError, writePageText } from "./writePage";

/** Job progress outlives the run by enough margin for a client to reconnect. */
export const PROGRESS_TTL_SECONDS = 60 * 60;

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

/** One ceiling for both providers, or one each (ADR 0012's pipeline). */
export function generationLimits(
    concurrency: number | GenerationConcurrency,
): GenerationConcurrency {
    return typeof concurrency === "number"
        ? { text: concurrency, image: concurrency }
        : concurrency;
}

/**
 * Every step, with the pointless retries taken out.
 *
 * A thrown step is retried five times with growing backoff. For a busy
 * provider that is the right answer; for a safety refusal, a Reading Level
 * the model keeps missing, or a bug, it buys the same no five times over
 * while a Guardian watches a spinner for minutes. So a failure nothing can
 * fix stops the run on the first attempt, and only a genuinely transient one
 * is handed back for the runner to retry.
 */
export function nonRetryingStep(runnerStep: StepRunner): StepRunner {
    return {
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
}

/**
 * The progress `state` each kind of unit publishes under. A Book reports
 * every unit as `working`; a Film tells its stages apart (ADR 0013:
 * writing, drawing, then its own narrating and filming).
 */
export type ProgressStages = { text: string; image: string };

export type GenerateContentOptions = {
    stages?: ProgressStages;
    /**
     * How many expensive units the whole job has, given the Page count, so
     * the ratio is a share of the job and not of this phase. A Book has
     * nothing after this phase: a text and an illustration per Page, plus
     * the Cover.
     */
    totalUnits?: (pageCount: number) => number;
    /** What the load step found, for a caller's audit row on failure. */
    onLoaded?: (loaded: LoadedStory) => void;
};

export type GeneratedStoryContent = {
    loaded: LoadedStory;
    plan: PagePlan;
    /** The whole picture as of the last unit: what `finish` publishes. */
    progress: StoryProgressData;
};

/** What the load step pins for the run. */
export type LoadedStory = {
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
    /**
     * The title the Guardian confirmed on the Blueprint, when there is
     * one. It is the Book's title: the cover is never asked for another.
     */
    blueprintTitle: string | null;
    /** What the Story is about, for the Parent Letter. */
    summary: string;
    /** The confirmed plan, page by page, for the Parent Letter. Empty for a Story made before the Blueprint. */
    letterArc: { label: string; line: string }[];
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
    /** The Story Settings frozen on the Blueprint (ADR 0012), resolved. */
    settings: StorySettings;
    /**
     * What the pages become: a Book's Pages, or a Film's Shots (SM17),
     * whose words are short, whose stills keep no Text Well and which each
     * carry a Motion Note. Read from the Story's Form.
     */
    medium: "book" | "film";
    /**
     * The frozen Storyline's Takeaway (SM4), for the last Page's writer
     * alone. Null on a Hard feeling Story and on one frozen before SM3.
     */
    takeaway: string | null;
    /**
     * How many Pages the plan will have. Computed inside the load step so
     * the very first progress event can already size the Story; the plan
     * itself is rebuilt outside, identically, from the same pinned inputs.
     */
    pageCount: number;
};

/**
 * The generation every Story gets, Book or Film (ADR 0013: one writer, one
 * illustrator, one set of gates): load, the pre-generation gate, the plan,
 * then a text and an illustration per Page with the title, dedication,
 * Parent Letter and Cover alongside. Resumable: what an earlier run made is
 * kept and only the gaps are generated.
 *
 * The engine (pure, @bramble/story) owns the plan: Beat order, Variant
 * choice, variable interpolation. One Page's text is one model call and one
 * step, per F4's granularity rule; progress is published per step under the
 * Story id, so the Guardian's SSE stream never appears stalled.
 *
 * Throws on failure; the caller owns what a failure means for its Story and
 * the terminal progress event. `step` is the caller's, already wrapped by
 * `nonRetryingStep`.
 */
export async function generateStoryContent(
    services: GenerateStoryServices,
    payload: { storyId: string; requestId: string },
    step: StepRunner,
    limits: GenerationConcurrency,
    options: GenerateContentOptions = {},
): Promise<GeneratedStoryContent> {
    const { db, ai, cache } = services;
    const { storyId, requestId } = payload;
    const stages = options.stages ?? { text: "working", image: "working" };
    const countUnits =
        options.totalUnits ?? ((pageCount: number) => pageCount * 2 + 1);

    const loaded = (await step.run("load", async () => {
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
        // The frozen Blueprint's Settings; a Story started before the
        // Blueprint carried them reads the Brief's, then the defaults.
        const storySettings = resolveStorySettings(
            row.blueprint?.settings ?? row.brief?.settings,
            row.createdAt,
        );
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
            blueprintTitle: row.blueprint?.title ?? null,
            summary:
                row.blueprint?.summary ??
                row.brief?.summary ??
                row.situationText ??
                "",
            letterArc: arc.map((step) => ({
                label: step.label,
                line: step.line,
            })),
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
            settings: storySettings,
            medium: row.form,
            takeaway: takeawayOf(row.blueprint?.storyline),
        } satisfies LoadedStory;
    })) as LoadedStory;
    options.onLoaded?.(loaded);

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
                scenario: { sensitive: loaded.scenarioSensitive },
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
        {
            steers: loaded.steers,
            context: loaded.context,
            settings: loaded.settings,
            takeaway: loaded.takeaway,
            medium: loaded.medium,
        },
    );

    // Progress counts every expensive unit the job has, of which this
    // phase makes a text and an illustration per Page, plus the Cover.
    const totalUnits = countUnits(plan.pageCount);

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
    const doneUnits = () =>
        donePages.size + illustratedPages.size + (coverPainted ? 1 : 0);
    const working = (message: string, stage: keyof ProgressStages) =>
        cache.publishProgress(
            storyId,
            {
                state: stages[stage],
                ratio: Math.min(doneUnits() / totalUnits, 0.99),
                message,
                terminal: false,
                data: units(),
            },
            PROGRESS_TTL_SECONDS,
        );

    /**
     * The pipeline (ADR 0012). Text calls and image calls answer to two
     * different rate limits, so each takes a slot from its own lane,
     * and nothing waits for a phase to end: a Page's illustration
     * starts the moment its text is written, the title and the Parent
     * Letter are written alongside the Pages, and the Cover is drawn as
     * soon as there is a title to draw it for. Wall time is roughly
     * max(texts, images) rather than their sum.
     *
     * Every expensive unit is still exactly one step (the README's
     * rule), so each retries alone and single-Page regeneration stays
     * the same code path.
     */
    const { lane, settle } = pipeline(step, limits);
    const textStep = lane("text");
    const imageStep = lane("image");

    // One Page's text = one model call = one step.
    const writePage = async (planned: PlannedPage): Promise<number> => {
        // Already written by an earlier run, and possibly edited
        // since: generating it again would overwrite a Guardian.
        if (donePages.has(planned.pageNumber)) {
            return planned.pageNumber;
        }
        const { text, sceneNote, motionNote } = await writePageText(
            ai,
            {
                planned,
                readingLevel: loaded.profile.readingLevel,
                sensitivities: loaded.sensitivities,
                medium: loaded.medium,
            },
            { requestId },
        );
        await db.insert(page).values({
            storyId,
            pageNumber: planned.pageNumber,
            beatId: planned.beatId,
            variantId: planned.variantId,
            text,
            sceneNote,
            motionNote,
        });
        donePages.add(planned.pageNumber);
        await working(
            `page ${planned.pageNumber} of ${plan.pageCount}`,
            "text",
        );
        return planned.pageNumber;
    };

    // S8: one Page's illustration = one image call = one step, so a
    // single Page's art retries alone and S9's single-Page redo is just
    // `illustratePage` again. Likeness anchors (Character Sheet of the
    // pinned Profile Version + House Style) live inside `illustratePage`.
    const drawPage = async (planned: PlannedPage) => {
        if (illustratedPages.has(planned.pageNumber)) return null;
        const { artKey } = await illustratePage(
            services,
            { storyId, pageNumber: planned.pageNumber },
            { requestId },
        );
        illustratedPages.add(planned.pageNumber);
        await working(
            `illustration ${planned.pageNumber} of ${plan.pageCount}`,
            "image",
        );
        return artKey;
    };

    const pageChain = async (planned: PlannedPage) => {
        const n = planned.pageNumber;
        await textStep(`page-${n}`, () => writePage(planned));
        donePages.add(n);
        await imageStep(`illustration-${n}`, () => drawPage(planned));
        illustratedPages.add(n);
        // A Shot whose writer left out its Motion Note gets one now, from
        // the Scene Note its still was drawn from (SM17).
        if (loaded.medium === "film") {
            await textStep(`motion-note-${n}`, () =>
                ensureMotionNote(
                    services,
                    {
                        storyId,
                        pageNumber: n,
                        sensitivities: loaded.sensitivities,
                    },
                    { requestId },
                ),
            );
        }
    };

    // S6: title, dedication and the Parent Letter, generated without
    // the Guardian being asked. They are stored on the Story row, not
    // on a Page, so a later Page regeneration (S10) can never touch
    // them or a Guardian's edits to them.
    const writeTitle = async () => {
        // A resume keeps the title it has, edited or not; a missing
        // Cover note then falls back inside `generateCover`.
        if (loaded.hasTitle) return;
        // The Blueprint's title is the one the Guardian confirmed, so the
        // cover carries it as it is; only a Story with no Blueprint title
        // (made before composition) is asked for one.
        const keepTitle = loaded.blueprintTitle !== null;
        const { value } = await ai.text.generate(
            {
                role: "text.bulk",
                system: WRITER_SYSTEM,
                schema: z.object({
                    title: keepTitle
                        ? z.string().optional()
                        : z.string().min(1),
                    dedication: z.string().min(1),
                    // Optional for the same reason as a page's: a model
                    // that drops it costs the Cover its note, not the run.
                    coverSceneNote: sceneNoteSchema.optional(),
                }),
                prompt: [
                    keepTitle
                        ? `The storybook for ${loaded.displayName} is called "${loaded.blueprintTitle}" and is about: ${loaded.summary}. ` +
                          `Write its dedication: one warm sentence to the child, no title.`
                        : `Write the title and the dedication for a storybook ` +
                          `for ${loaded.displayName} about "${loaded.scenarioTitle}". ` +
                          `The title is four words or fewer, concrete, something a child would say, with no colon; the dedication ` +
                          `is one warm sentence to the child.`,
                    "",
                    ...influenceLines(loaded.settings, "writer"),
                    "",
                    "Also write a coverSceneNote for the illustrator: one or two sentences describing the cover as a single picture — " +
                        `${loaded.profile.name} in the place where this story happens, warm and inviting, looking toward the reader. ` +
                        "Describe people and places, never words, signs or letters. Keep the top third of the picture quiet, because the title will be printed over it.",
                ].join("\n"),
            },
            { requestId },
        );
        const title =
            loaded.blueprintTitle ?? value.title ?? loaded.scenarioTitle;
        // S14 gate 2, exactly as for a Page: not-ok is never persisted.
        // Gated on the title the cover will carry, whichever wrote it.
        const verdict = await postGenerationGate(
            ai,
            {
                text: [title, value.dedication, value.coverSceneNote]
                    .filter(Boolean)
                    .join("\n"),
                sensitivities: loaded.sensitivities,
            },
            { requestId },
        );
        if (!verdict.ok) {
            throw new GateRejectedError(verdict.reason);
        }
        await db
            .update(story)
            .set({
                title,
                dedication: value.dedication,
                coverSceneNote: value.coverSceneNote ?? null,
            })
            .where(eq(story.id, storyId));
    };

    const writeParentLetter = async () => {
        if (loaded.hasParentLetter) return;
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
                prompt: parentLetterPrompt({
                    title: loaded.blueprintTitle ?? loaded.scenarioTitle,
                    displayName: loaded.displayName,
                    childName: loaded.profile.name,
                    ageBand: loaded.profile.ageBand,
                    summary: loaded.summary,
                    arc: loaded.letterArc,
                }),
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
                sensitivities: loaded.sensitivities,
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
    };

    // The Cover (title + Hero art) is its own step for the same reason.
    const drawCover = async () => {
        if (loaded.hasCover) return null;
        const { coverKey } = await generateCover(
            services,
            { storyId },
            { requestId },
        );
        coverPainted = true;
        await working("cover", "image");
        return coverKey;
    };

    const backMatter = async () => {
        await textStep("title-dedication", writeTitle);
        await Promise.all([
            textStep("parent-letter", writeParentLetter),
            imageStep("cover", drawCover).then(() => {
                coverPainted = true;
            }),
        ]);
    };

    await settle([
        ...plan.pages.map((planned) => () => pageChain(planned)),
        backMatter,
    ]);
    return { loaded, plan, progress: units() };
}

/**
 * The Story generation job (S4): the shared generation, then the Story is
 * `ready_for_review` for the Guardian's Preview (ADR 0002).
 *
 * A failure marks the Story `failed` with a Guardian-facing reason and a
 * terminal progress event, and the job returns normally: the failure is a
 * recorded outcome, not an unhandled crash. The Book's charge (SM10) is
 * refunded in full in the same transaction that marks it failed, keyed by
 * the charge, so a re-run step gives nothing back twice.
 */
export async function runGenerateStory(
    services: GenerateStoryServices,
    payload: EventPayload<"story/generate">,
    runnerStep: StepRunner,
    concurrency: number | GenerationConcurrency,
): Promise<{ storyId: string; status: "ready_for_review" | "failed" }> {
    const { db, cache } = services;
    const { storyId, requestId } = payload;
    const step = nonRetryingStep(runnerStep);

    let loaded: LoadedStory | undefined;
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
        const { plan, progress } = await generateStoryContent(
            services,
            payload,
            step,
            generationLimits(concurrency),
            { onLoaded: (found) => void (loaded = found) },
        );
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
                    data: progress,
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
            await refundAllOn(db, storyId, [
                db
                    .update(story)
                    .set({
                        status: "failed",
                        failureReason: failure.reason,
                        failureCode: failure.code,
                    })
                    .where(eq(story.id, storyId)),
            ]);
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
