import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import type { Email } from "@bramble/email";
import { film, type FilmContent } from "@bramble/db/schema/film";
import { page, story } from "@bramble/db/schema/story";
import {
    COVER_SECONDS,
    cameraMove,
    filmSeconds,
    pageSeconds,
    readAmbience,
    type CameraMove,
    type Stitcher,
} from "@bramble/film";
import { fanOut, type EventPayload, type StepRunner } from "@bramble/jobs";
import { resolveStorySettings, type StorySettings } from "@bramble/story";
import type { Storage, StorageKey } from "@bramble/storage";
import { asc, eq } from "drizzle-orm";

import {
    describeFailure,
    GuardianFacingError,
    logFailure,
    type Failure,
} from "../failure";
import {
    recordGenerationEvent,
    type GenerationOutcome,
} from "../generation-events";
import { notifyFilm, type FilmOutcome } from "../notify";
import {
    FILM_STAGES,
    filmLocation,
    filmUnits,
    type FilmProgressData,
} from "./generateFilm";
import { PROGRESS_TTL_SECONDS } from "./generateStory";

/**
 * The Film render job (FM6, ADR 0013).
 *
 * It reads only what `film/generate` left — a baked frame per Page and the
 * Cover, a Narration per Page — and nothing the writer or illustrator
 * made: the frame is the asset, so the stitcher behind it is swappable.
 *
 * One step per clip (the Cover's, then each Page's, with the rule-chosen
 * Camera Move and the Page length rule), one `assemble` with the Mood's
 * Ambience when the Blueprint's switch is on, one `probe` that checks the
 * mp4 is the length it should be and has sound, and one `store` that
 * freezes everything into a `film` row that is never updated. Each step is
 * one bounded ffmpeg call, so it fits a serverless function's limits, and
 * each retries alone by the runner's policy. A Film that fails, fails
 * whole: the Story is `failed` with a reason and there is no `film` row.
 */

export type RenderFilmServices = {
    db: Database;
    storage: Storage;
    cache: Cache;
    stitcher: Stitcher;
    /** The "ready" and "did not come out" emails (FM7). Optional, as for a Book. */
    notify?: { email: Email; baseUrl: string } | undefined;
};

/** What a Guardian is told when the Film could not be put together. */
export const RENDER_FAILURE_REASON =
    "The film did not come out right when it was put together.";

/** How far the mp4 may stray from the length its clips add up to. */
export const DURATION_TOLERANCE_SECONDS = 2;

/** One clip to cut: the Cover or a Page, with everything it is cut from. */
type ClipUnit = {
    /** `cover`, or the Page number: names the step and the stored clip. */
    id: "cover" | number;
    frameKey: string;
    narrationKey: string | null;
    seconds: number;
    move: CameraMove;
};

/**
 * Everything the render reads, gathered once in the `load` step so a
 * replayed run sees the same Film whatever the rows look like by then.
 * JSON-safe: it crosses the step boundary.
 */
type RenderPlan = {
    /** Set when a Film was already made for this Story: nothing to do. */
    existingFilmId: string | null;
    childId: string;
    profileVersionId: string;
    title: string | null;
    settings: StorySettings;
    voice: string;
    ambience: boolean;
    watermark: boolean;
    cover: ClipUnit;
    pages: Array<ClipUnit & { id: number; text: string }>;
};

/**
 * A Film's render progress: generation's whole picture (every Page written,
 * drawn, framed and narrated by now), plus which clips are cut and whether
 * the mp4 is made. Cumulative on every event, as generation's is.
 */
export type FilmRenderProgressData = FilmProgressData & {
    stage: typeof FILM_STAGES.filming;
    clipped: number[];
    coverClip: boolean;
    filmed: boolean;
    /** The made Film, on the terminal event, for whoever is watching. */
    filmId?: string;
};

/**
 * The render saying no: the Guardian gets the render's reason, the log gets
 * what was actually wrong. Never retried — a missing frame or a silent mp4
 * is the same on the next attempt.
 */
class RenderRejectedError extends GuardianFacingError {
    constructor(readonly detail: string) {
        super(RENDER_FAILURE_REASON, "film_render");
    }
}

function renderRejected(detail: string): RenderRejectedError {
    return new RenderRejectedError(detail);
}

/** The Guardian's reason: the error's own, or the render's for a crash. */
function describeRenderFailure(error: unknown): Failure {
    const failure = describeFailure(error);
    if (error instanceof RenderRejectedError) {
        return { ...failure, detail: error.detail };
    }
    // An ffmpeg crash or a storage outage that outlived its retries is not
    // a model failure, and "writing" is the wrong word for it.
    return failure.code === "internal"
        ? { ...failure, reason: RENDER_FAILURE_REASON }
        : failure;
}

/** Reads what `film/generate` left, or says why there is no Film to cut. */
async function loadRenderPlan(
    db: Database,
    storyId: string,
): Promise<RenderPlan> {
    const [row] = await db
        .select()
        .from(story)
        .where(eq(story.id, storyId))
        .limit(1);
    if (!row) throw renderRejected(`Story ${storyId} not found`);
    if (row.form !== "film") {
        throw renderRejected(`Story ${storyId} is a ${row.form}, not a Film`);
    }

    const [made] = await db
        .select({ id: film.id })
        .from(film)
        .where(eq(film.storyId, storyId))
        .limit(1);

    const blueprint = row.blueprint;
    const filmContent = row.filmContent;
    if (!blueprint?.voice) {
        throw renderRejected(`Film Story ${storyId} has no Voice`);
    }
    if (!filmContent?.coverFrameKey) {
        throw renderRejected(`Film Story ${storyId} has no Cover frame`);
    }
    const settings = resolveStorySettings(blueprint.settings);

    const rows = await db
        .select()
        .from(page)
        .where(eq(page.storyId, storyId))
        .orderBy(asc(page.pageNumber));
    if (rows.length === 0) {
        throw renderRejected(`Film Story ${storyId} has no Pages`);
    }

    const pages = rows.map((p, index) => {
        const content = p.filmContent;
        if (!content?.frameKey || !content.narrationKey) {
            throw renderRejected(
                `Page ${p.pageNumber} of ${storyId} has no frame or Narration`,
            );
        }
        return {
            id: p.pageNumber,
            text: p.text,
            frameKey: content.frameKey,
            narrationKey: content.narrationKey,
            seconds: pageSeconds({
                narrationSeconds: content.narrationSeconds,
            }),
            move: cameraMove({
                pageIndex: index,
                pageCount: rows.length,
                mood: settings.mood,
                isCover: false,
            }),
        };
    });

    return {
        existingFilmId: made?.id ?? null,
        childId: row.childId,
        profileVersionId: row.profileVersionId,
        title: row.title,
        settings,
        voice: blueprint.voice,
        ambience: blueprint.ambience !== false,
        watermark: filmContent.watermark,
        cover: {
            id: "cover",
            frameKey: filmContent.coverFrameKey,
            narrationKey: null,
            seconds: COVER_SECONDS,
            move: cameraMove({
                pageIndex: 0,
                pageCount: rows.length,
                mood: settings.mood,
                isCover: true,
            }),
        },
        pages,
    };
}

export async function runRenderFilm(
    services: RenderFilmServices,
    payload: EventPayload<"film/render">,
    step: StepRunner,
    concurrency: number,
): Promise<{
    storyId: string;
    status: "film_ready" | "failed";
    filmId: string | null;
}> {
    const { db, storage, cache, stitcher } = services;
    const { storyId, requestId } = payload;

    let plan: RenderPlan | undefined;
    /** One audit row per render, success or failure (S15). */
    const audit = (outcome: GenerationOutcome, outputs?: unknown) =>
        plan
            ? recordGenerationEvent(db, {
                  requestId,
                  childId: plan.childId,
                  kind: "film_render",
                  inputs: { storyId },
                  outputs,
                  outcome,
              })
            : Promise.resolve(null);

    /** The Film's own ending, by email, from its own step (FM7). */
    const notify = async (outcome: FilmOutcome) => {
        if (!services.notify) return;
        const { email, baseUrl } = services.notify;
        await step.run(outcome.made ? "notify" : "notify-failed", () =>
            notifyFilm(
                {
                    db,
                    email,
                    baseUrl,
                    onProblem: (detail) =>
                        logFailure(
                            "film/notify",
                            { requestId, storyId },
                            {
                                reason: "The film is finished; the email about it was not sent.",
                                code: "internal",
                                retryable: false,
                                detail,
                            },
                        ),
                },
                storyId,
                outcome,
            ),
        );
    };

    try {
        // Memoised, so a run replayed after `store` still sees the Story
        // as it was when the render began rather than finding its own Film
        // and stopping short of the email.
        plan = (await step.run("load", () =>
            loadRenderPlan(db, storyId),
        )) as RenderPlan;
        const loaded = plan;
        const { childId, settings } = loaded;
        const { format, mood } = settings;

        // A re-run of a render that already made its Film: the `film` row
        // is never updated (ADR 0002 applied to Films), so there is nothing
        // to do and nothing to send again.
        if (loaded.existingFilmId) {
            return {
                storyId,
                status: "film_ready",
                filmId: loaded.existingFilmId,
            };
        }

        const pageNumbers = loaded.pages.map((p) => p.id);
        const units = filmUnits(loaded.pages.length);
        const clipped = new Set<number>();
        let coverClip = false;
        let filmed = false;
        let after = 0;
        const progress = (filmId?: string): FilmRenderProgressData => ({
            pageCount: loaded.pages.length,
            written: pageNumbers,
            illustrated: pageNumbers,
            cover: true,
            framed: pageNumbers,
            narrated: pageNumbers,
            coverFrame: true,
            stage: FILM_STAGES.filming,
            clipped: [...clipped].sort((a, b) => a - b),
            coverClip,
            filmed,
            ...(filmId ? { filmId } : {}),
        });
        const publish = (message: string) =>
            cache.publishProgress(
                storyId,
                {
                    state: FILM_STAGES.filming,
                    ratio: Math.min(
                        (units.generate +
                            clipped.size +
                            (coverClip ? 1 : 0) +
                            after) /
                            units.total,
                        0.99,
                    ),
                    message,
                    terminal: false,
                    data: progress(),
                },
                PROGRESS_TTL_SECONDS,
            );

        /** A stored object the render needs; missing is not retryable. */
        const read = async (key: string) => {
            const found = await storage.get("private", key as StorageKey);
            if (!found) throw renderRejected(`missing asset ${key}`);
            return found.body;
        };
        const keep = async (purpose: string, bytes: Uint8Array) =>
            (
                await storage.put(
                    "private",
                    filmLocation(childId, storyId, purpose),
                    "mp4",
                    bytes,
                    { contentType: "video/mp4" },
                )
            ).key;

        // One clip per step: the frame moved by its Camera Move for its
        // length, its Narration under it. The clip goes to storage and
        // the step returns its key: video does not cross a step boundary.
        const clips = [loaded.cover, ...loaded.pages];
        const clipKeys = (await fanOut(
            step,
            clips,
            { concurrency, stepId: (unit) => `clip-${unit.id}` },
            async (unit) => {
                const bytes = await stitcher.clip({
                    frame: await read(unit.frameKey),
                    narration: unit.narrationKey
                        ? await read(unit.narrationKey)
                        : null,
                    move: unit.move,
                    seconds: unit.seconds,
                    format,
                });
                const key = await keep(`clip-${unit.id}`, bytes);
                if (unit.id === "cover") coverClip = true;
                else clipped.add(unit.id);
                await publish(
                    unit.id === "cover"
                        ? "clip cover"
                        : `clip ${unit.id} of ${loaded.pages.length}`,
                );
                return key;
            },
        )) as string[];
        // Set again out here: on a replayed run the steps above answer
        // from memory without running their bodies, and the ratio must
        // not go backwards.
        pageNumbers.forEach((n) => clipped.add(n));
        coverClip = true;

        // The whole Film, in playing order, with the Mood's Ambience under
        // it unless the Guardian switched it off on the Blueprint.
        const filmKey = (await step.run("assemble", async () => {
            const bytes = await stitcher.assemble({
                clips: await Promise.all(clipKeys.map(read)),
                ambience: loaded.ambience ? await readAmbience(mood) : null,
                format,
            });
            const key = await keep("film", bytes);
            filmed = true;
            after = 1;
            await publish("assemble");
            return key;
        })) as string;
        filmed = true;
        after = 1;

        // The check before it is kept: an mp4 that is silent, or shorter or
        // longer than its clips add up to, is never delivered. Asking again
        // gets the same answer, so a rejection is not retried.
        const expected = filmSeconds(clips.map((unit) => unit.seconds));
        const { durationSeconds } = (await step.run("probe", async () => {
            const probe = await stitcher.probe(await read(filmKey));
            if (!probe.hasAudio) {
                throw renderRejected(`${filmKey} has no audio stream`);
            }
            if (
                Math.abs(probe.durationSeconds - expected) >
                DURATION_TOLERANCE_SECONDS
            ) {
                throw renderRejected(
                    `${filmKey} runs ${probe.durationSeconds}s; expected ${expected.toFixed(2)}s`,
                );
            }
            after = 2;
            await publish("probe");
            return { durationSeconds: probe.durationSeconds };
        })) as { durationSeconds: number };
        after = 2;

        // Frozen in one insert and never updated: a later Profile edit, a
        // new Voice list or a re-run cannot reach it. On a conflict the
        // Film already made stands, untouched.
        const filmId = (await step.run("store", async () => {
            const content: FilmContent = {
                title: loaded.title,
                cover: {
                    frameKey: loaded.cover.frameKey,
                    seconds: loaded.cover.seconds,
                },
                pages: loaded.pages.map((p) => ({
                    pageNumber: p.id,
                    text: p.text,
                    frameKey: p.frameKey,
                    narrationKey: p.narrationKey,
                    seconds: p.seconds,
                })),
            };
            const [inserted] = await db
                .insert(film)
                .values({
                    childId,
                    storyId,
                    profileVersionId: loaded.profileVersionId,
                    content,
                    format,
                    voice: loaded.voice,
                    mood,
                    ambience: loaded.ambience,
                    durationSeconds,
                    storageKey: filmKey,
                    watermark: loaded.watermark,
                })
                .onConflictDoNothing({ target: film.storyId })
                .returning({ id: film.id });
            const id =
                inserted?.id ??
                (
                    await db
                        .select({ id: film.id })
                        .from(film)
                        .where(eq(film.storyId, storyId))
                        .limit(1)
                )[0]?.id;
            if (!id) throw new Error(`film row for ${storyId} not written`);

            await db
                .update(story)
                .set({
                    status: "film_ready",
                    failureReason: null,
                    failureCode: null,
                })
                .where(eq(story.id, storyId));
            await audit("succeeded", {
                filmId: id,
                durationSeconds,
                format,
                clips: clips.length,
            });
            after = 3;
            await cache.publishProgress(
                storyId,
                {
                    state: "completed",
                    ratio: 1,
                    terminal: true,
                    data: progress(id),
                },
                PROGRESS_TTL_SECONDS,
            );
            return id;
        })) as string;

        await notify({ made: true, filmId });
        return { storyId, status: "film_ready", filmId };
    } catch (error) {
        const failure = describeRenderFailure(error);
        logFailure("film/render", { requestId, storyId }, failure);

        await step.run("mark-failed", async () => {
            await db
                .update(story)
                .set({
                    status: "failed",
                    failureReason: failure.reason,
                    failureCode: failure.code,
                })
                .where(eq(story.id, storyId));
            await audit("failed", {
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
        await notify({ made: false });
        return { storyId, status: "failed", filmId: null };
    }
}
