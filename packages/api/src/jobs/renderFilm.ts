import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import type { Email } from "@bramble/email";
import { film, type FilmContent } from "@bramble/db/schema/film";
import { page, story } from "@bramble/db/schema/story";
import {
    COVER_SECONDS,
    cameraMove,
    pageSeconds,
    readAmbience,
    type Stitcher,
} from "@bramble/film";
import type { EventPayload, StepRunner } from "@bramble/jobs";
import { resolveStorySettings, type StorySettings } from "@bramble/story";
import type { Storage } from "@bramble/storage";
import { asc, eq } from "drizzle-orm";

import { describeFailure, logFailure, type Failure } from "../failure";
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
import {
    RENDER_FAILURE_REASON,
    RenderRejectedError,
    renderRejected,
    stitchFromFrames,
    type ClipUnit,
} from "./stitch";

/**
 * The Film render job (FM6, ADR 0013).
 *
 * It reads only what `film/generate` left — a baked frame per Page and the
 * Cover, a Narration per Page — and nothing the writer or illustrator
 * made: the frame is the asset, so the stitcher behind it is swappable.
 *
 * The rule-chosen Camera Move and the Page length rule decide each clip;
 * `stitchFromFrames` cuts them, assembles them with the Mood's Ambience
 * when the Blueprint's switch is on, and checks the mp4. One `store` step
 * then freezes everything into a `film` row that is never updated. A Film
 * that fails, fails whole: the Story is `failed` with a reason and there
 * is no `film` row.
 */

export type RenderFilmServices = {
    db: Database;
    storage: Storage;
    cache: Cache;
    stitcher: Stitcher;
    /** The "ready" and "did not come out" emails (FM7). Optional, as for a Book. */
    notify?: { email: Email; baseUrl: string } | undefined;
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
        let clipped: number[] = [];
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
            clipped,
            coverClip,
            filmed,
            ...(filmId ? { filmId } : {}),
        });

        const clips = [loaded.cover, ...loaded.pages];
        const { storageKey: filmKey, durationSeconds } = await stitchFromFrames(
            { storage, stitcher },
            step,
            {
                clips,
                format,
                // The Mood's Ambience under it, unless the Guardian switched
                // it off on the Blueprint.
                ambience: () =>
                    loaded.ambience
                        ? readAmbience(mood)
                        : Promise.resolve(null),
                keep: async (purpose, bytes) =>
                    (
                        await storage.put(
                            "private",
                            filmLocation(childId, storyId, purpose),
                            "mp4",
                            bytes,
                            { contentType: "video/mp4" },
                        )
                    ).key,
                concurrency,
                onProgress: (message, state) => {
                    clipped = state.clipped
                        .filter((id): id is number => id !== "cover")
                        .sort((a, b) => a - b);
                    coverClip = state.clipped.includes("cover");
                    filmed = state.assembled;
                    after = (state.assembled ? 1 : 0) + (state.probed ? 1 : 0);
                    return cache.publishProgress(
                        storyId,
                        {
                            state: FILM_STAGES.filming,
                            ratio: Math.min(
                                (units.generate +
                                    state.clipped.length +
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
                },
            },
        );
        // Set again out here: on a replayed run the stitch's steps answer
        // from memory without reporting, and the record must still say so.
        clipped = pageNumbers;
        coverClip = true;
        filmed = true;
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
