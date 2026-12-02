import type { Ai } from "@bramble/ai";
import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import { profileVersion } from "@bramble/db/schema/child";
import { page, story } from "@bramble/db/schema/story";
import {
    NonRetriableError,
    Semaphore,
    type EventPayload,
    type GenerationConcurrency,
    type StepRunner,
} from "@bramble/jobs";
import type { Storage } from "@bramble/storage";
import {
    applyArcEdit,
    editActionSchema,
    resolveStorySettings,
    settingsChangeEffect,
    type EditAction,
    type EngineProfile,
} from "@bramble/story";
import { and, asc, desc, eq } from "drizzle-orm";

import { describeFailure, logFailure } from "../failure";
import { widenSensitivities } from "../household";
import { recordGenerationEvent } from "../generation-events";
import { generateCover, illustratePage } from "./illustrateStory";
import { rebuildPagePlan } from "./plan";
import { writePageText } from "./writePage";

/** Job progress outlives the run by enough margin for a client to reconnect. */
const PROGRESS_TTL_SECONDS = 60 * 60;

export type EditStoryServices = {
    db: Database;
    ai: Ai;
    cache: Cache;
    storage: Storage;
};

/**
 * Carrying out an editing turn's actions (ADR 0012).
 *
 * The structural changes — a page inserted or removed, a Setting changed —
 * are applied first, in one step, to the page rows and to the Blueprint's
 * arc, which from here on is the record of the Story *as it now stands*
 * rather than only as it was confirmed. Then every page the actions touched
 * is written and drawn again through exactly the code that made it the
 * first time: the same writer, the same gates, the same illustrator, with
 * text and image calls interleaved under their own ceilings.
 *
 * The Story is `generating` while this runs — the Preview would race the
 * job — and `ready_for_review` again when it ends, whatever happened: a
 * failed edit leaves the Guardian with the book they had plus whatever
 * landed, never with a dead Story.
 */
export async function runEditStory(
    services: EditStoryServices,
    payload: EventPayload<"story/edit">,
    step: StepRunner,
    concurrency: number | GenerationConcurrency,
): Promise<{ storyId: string; status: "ready_for_review" }> {
    const { db, ai, cache } = services;
    const { storyId, requestId } = payload;
    const limits: GenerationConcurrency =
        typeof concurrency === "number"
            ? { text: concurrency, image: concurrency }
            : concurrency;

    const actions = payload.actions.flatMap((raw) => {
        const parsed = editActionSchema.safeParse(raw);
        return parsed.success ? [parsed.data] : [];
    });

    type Restructured = {
        /** Pages whose words are written again (and then drawn again). */
        rewrite: Array<{ pageNumber: number; instruction?: string }>;
        /** Pages whose picture is drawn again, words kept. */
        redraw: Array<{ pageNumber: number; instruction?: string }>;
        cover: boolean;
        pageCount: number;
    };

    try {
        const work = (await step.run("restructure", async () => {
            const [row] = await db
                .select()
                .from(story)
                .where(eq(story.id, storyId))
                .limit(1);
            if (!row) throw new NonRetriableError(`Story ${storyId} not found`);
            if (!row.blueprint) {
                throw new NonRetriableError("This Story has no plan to edit");
            }

            let arc = [...row.blueprint.arc];
            let settings = resolveStorySettings(
                row.blueprint.settings ?? row.brief?.settings,
                row.createdAt,
            );
            const rewrite = new Map<number, string | undefined>();
            const redraw = new Map<number, string | undefined>();
            let redrawAll = false;
            let rewriteAll = false;
            let cover = false;

            const rows = async () =>
                db
                    .select()
                    .from(page)
                    .where(eq(page.storyId, storyId))
                    .orderBy(asc(page.pageNumber));

            /** Renumbers the rows the structural edit moved, highest first. */
            const renumber = async (moved: Map<number, number>) => {
                const entries = [...moved.entries()]
                    .filter(([from, to]) => from !== to)
                    .sort(([a], [b]) => b - a);
                for (const [from, to] of entries) {
                    await db
                        .update(page)
                        .set({ pageNumber: to })
                        .where(
                            and(
                                eq(page.storyId, storyId),
                                eq(page.pageNumber, from),
                            ),
                        );
                }
                for (const map of [rewrite, redraw]) {
                    const next = new Map<number, string | undefined>();
                    for (const [n, instruction] of map) {
                        const to = moved.get(n);
                        if (to !== undefined) next.set(to, instruction);
                    }
                    map.clear();
                    for (const [n, i] of next) map.set(n, i);
                }
            };

            for (const action of actions) {
                switch (action.kind) {
                    case "rewrite_page":
                        rewrite.set(action.pageNumber, action.instruction);
                        break;
                    case "redraw_page":
                        redraw.set(action.pageNumber, action.instruction);
                        break;
                    case "remove_page": {
                        const edit = applyArcEdit(arc, action);
                        arc = edit.arc;
                        await db
                            .delete(page)
                            .where(
                                and(
                                    eq(page.storyId, storyId),
                                    eq(page.pageNumber, action.pageNumber),
                                ),
                            );
                        await renumber(edit.moved);
                        break;
                    }
                    case "insert_page": {
                        const edit = applyArcEdit(arc, action);
                        arc = edit.arc;
                        // The rows after the gap move up one, highest
                        // first so the unique index on (story, page
                        // number) never sees two of one; then the new row
                        // takes the gap.
                        await renumber(edit.moved);
                        const inserted = arc[edit.insertedAt! - 1]!;
                        await db.insert(page).values({
                            storyId,
                            pageNumber: edit.insertedAt!,
                            beatId: inserted.beatId,
                            variantId: "composed",
                            // Written in a moment; never shown as is.
                            text: inserted.line,
                            sceneNote: null,
                            artKey: null,
                        });
                        rewrite.set(edit.insertedAt!, undefined);
                        break;
                    }
                    case "set_settings": {
                        const effect = settingsChangeEffect(action.settings);
                        settings = resolveStorySettings({
                            ...settings,
                            ...action.settings,
                        });
                        if (effect === "rewrite_and_redraw") rewriteAll = true;
                        if (effect !== "none") {
                            redrawAll = true;
                            cover = true;
                        }
                        break;
                    }
                }
            }

            const current = await rows();
            await db
                .update(story)
                .set({
                    blueprint: { ...row.blueprint, arc, settings },
                    brief: row.brief ? { ...row.brief, settings } : row.brief,
                    updatedAt: new Date(),
                })
                .where(eq(story.id, storyId));

            const every = current.map((r) => r.pageNumber);
            const rewriteList = rewriteAll
                ? every.map((n) => ({
                      pageNumber: n,
                      instruction: rewrite.get(n),
                  }))
                : [...rewrite.entries()].map(([pageNumber, instruction]) => ({
                      pageNumber,
                      instruction,
                  }));
            const rewritten = new Set(rewriteList.map((r) => r.pageNumber));
            const redrawList = (
                redrawAll ? every.map((n) => ({ pageNumber: n })) : []
            )
                .concat(
                    [...redraw.entries()].map(([pageNumber, instruction]) => ({
                        pageNumber,
                        instruction,
                    })),
                )
                .filter((r) => !rewritten.has(r.pageNumber));

            await cache.publishProgress(
                storyId,
                {
                    state: "started",
                    ratio: 0,
                    terminal: false,
                    data: {
                        pageCount: current.length,
                        written: every,
                        illustrated: current
                            .filter(
                                (r) =>
                                    r.artKey !== null &&
                                    !rewritten.has(r.pageNumber) &&
                                    !redrawList.some(
                                        (d) => d.pageNumber === r.pageNumber,
                                    ),
                            )
                            .map((r) => r.pageNumber),
                        cover: row.coverKey !== null && !cover,
                    },
                },
                PROGRESS_TTL_SECONDS,
            );

            return {
                rewrite: rewriteList,
                redraw: redrawList,
                cover,
                pageCount: current.length,
            } satisfies Restructured;
        })) as Restructured;

        // Pure and deterministic from the amended Blueprint.
        const [row] = await db
            .select()
            .from(story)
            .where(eq(story.id, storyId))
            .limit(1);
        const [pinned] = await db
            .select()
            .from(profileVersion)
            .where(eq(profileVersion.id, row!.profileVersionId))
            .limit(1);
        if (!row || !pinned) {
            throw new NonRetriableError(
                "The Story's pinned Profile is missing",
            );
        }
        const engineProfile: EngineProfile = {
            name: pinned.name,
            pronouns: pinned.pronouns,
            ageBand: pinned.ageBand,
            readingLevel: pinned.readingLevel,
            familyStructure: pinned.familyStructure,
            worldDetails: pinned.worldDetails,
            lexicon: pinned.lexicon,
        } as EngineProfile;
        const sensitivities = await widenSensitivities(
            db,
            row.childId,
            pinned.sensitivities,
        );
        const plan = await rebuildPagePlan(db, row, engineProfile);

        const totalUnits =
            work.rewrite.length * 2 + work.redraw.length + (work.cover ? 1 : 0);
        let done = 0;
        const written = new Set<number>();
        const illustrated = new Set<number>();
        const working = async (message: string) => {
            done += 1;
            await cache.publishProgress(
                storyId,
                {
                    state: "working",
                    ratio: Math.min(done / Math.max(totalUnits, 1), 0.99),
                    message,
                    terminal: false,
                    data: {
                        pageCount: work.pageCount,
                        written: [...written].sort((a, b) => a - b),
                        illustrated: [...illustrated].sort((a, b) => a - b),
                        cover: false,
                    },
                },
                PROGRESS_TTL_SECONDS,
            );
        };

        const textSlots = new Semaphore(limits.text);
        const imageSlots = new Semaphore(limits.image);
        const stamp = row.updatedAt.getTime();

        const rewriteChain = async (item: {
            pageNumber: number;
            instruction?: string;
        }) => {
            const planned = plan.pages.find(
                (p) => p.pageNumber === item.pageNumber,
            );
            if (!planned) return;
            await textSlots.use(() =>
                step.run(`edit-${stamp}-page-${item.pageNumber}`, async () => {
                    const { text, sceneNote } = await writePageText(
                        ai,
                        {
                            planned,
                            readingLevel: engineProfile.readingLevel,
                            sensitivities,
                            instruction: item.instruction,
                        },
                        { requestId },
                    );
                    await db
                        .update(page)
                        .set({ text, sceneNote, artKey: null })
                        .where(
                            and(
                                eq(page.storyId, storyId),
                                eq(page.pageNumber, item.pageNumber),
                            ),
                        );
                    await recordGenerationEvent(db, {
                        requestId,
                        childId: row.childId,
                        kind: "page_text",
                        skeletonVersionId: row.skeletonVersionId,
                        inputs: {
                            storyId,
                            pageNumber: item.pageNumber,
                            instruction: item.instruction ?? null,
                            edit: true,
                        },
                        outputs: { text },
                        outcome: "succeeded",
                    });
                    written.add(item.pageNumber);
                    await working(`page ${item.pageNumber}`);
                }),
            );
            await imageSlots.use(() =>
                step.run(
                    `edit-${stamp}-illustration-${item.pageNumber}`,
                    async () => {
                        await illustratePage(
                            services,
                            { storyId, pageNumber: item.pageNumber },
                            { requestId },
                        );
                        illustrated.add(item.pageNumber);
                        await working(`illustration ${item.pageNumber}`);
                    },
                ),
            );
        };

        const redrawChain = async (item: {
            pageNumber: number;
            instruction?: string;
        }) =>
            imageSlots.use(() =>
                step.run(
                    `edit-${stamp}-redraw-${item.pageNumber}`,
                    async () => {
                        if (item.instruction) {
                            // A fresh Scene Note carries the parent's words
                            // into the picture; the page's words stay.
                            await db
                                .update(page)
                                .set({ sceneNote: null })
                                .where(
                                    and(
                                        eq(page.storyId, storyId),
                                        eq(page.pageNumber, item.pageNumber),
                                    ),
                                );
                        }
                        await illustratePage(
                            services,
                            {
                                storyId,
                                pageNumber: item.pageNumber,
                                attempt: item.instruction ? 1 : 0,
                            },
                            { requestId },
                        );
                        illustrated.add(item.pageNumber);
                        await working(`illustration ${item.pageNumber}`);
                    },
                ),
            );

        const outcomes = await Promise.allSettled([
            ...work.rewrite.map(rewriteChain),
            ...work.redraw.map(redrawChain),
            ...(work.cover
                ? [
                      imageSlots.use(() =>
                          step.run(`edit-${stamp}-cover`, async () => {
                              await generateCover(
                                  services,
                                  { storyId },
                                  { requestId },
                              );
                              await working("cover");
                          }),
                      ),
                  ]
                : []),
        ]);
        const failure = outcomes.find(
            (o): o is PromiseRejectedResult => o.status === "rejected",
        );

        await step.run("finish", async () => {
            await db
                .update(story)
                .set({ status: "ready_for_review" })
                .where(eq(story.id, storyId));
            const described = failure ? describeFailure(failure.reason) : null;
            if (described) {
                logFailure("story/edit", { requestId, storyId }, described);
            }
            await cache.publishProgress(
                storyId,
                {
                    state: described ? "failed" : "completed",
                    ratio: described ? null : 1,
                    message: described?.reason,
                    terminal: true,
                },
                PROGRESS_TTL_SECONDS,
            );
        });

        return { storyId, status: "ready_for_review" };
    } catch (error) {
        const failure = describeFailure(error);
        logFailure("story/edit", { requestId, storyId }, failure);
        await step.run("recover", async () => {
            await db
                .update(story)
                .set({ status: "ready_for_review" })
                .where(eq(story.id, storyId));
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
        return { storyId, status: "ready_for_review" };
    }
}

/** The most recent page number a Story has, for callers sizing a ceiling. */
export async function pageCountOf(
    db: Database,
    storyId: string,
): Promise<number> {
    const [last] = await db
        .select({ pageNumber: page.pageNumber })
        .from(page)
        .where(eq(page.storyId, storyId))
        .orderBy(desc(page.pageNumber))
        .limit(1);
    return last?.pageNumber ?? 0;
}

export type { EditAction };
