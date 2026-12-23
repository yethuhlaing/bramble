import type { Ai, BoundVideoModel } from "@bramble/ai";
import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import type { Email } from "@bramble/email";
import { profileVersion } from "@bramble/db/schema/child";
import { page, story } from "@bramble/db/schema/story";
import {
    COVER_SECONDS,
    MAX_CLIP_SECONDS,
    SHOT_TAIL_SECONDS,
    bakeFrame,
    cameraMove,
    clipLength,
    readAmbience,
    type Stitcher,
} from "@bramble/film";
import type {
    EventPayload,
    GenerationConcurrency,
    StepRunner,
} from "@bramble/jobs";
import {
    resolveStorySettings,
    shotWordCount,
    type Sensitivities,
    type StorySettings,
} from "@bramble/story";
import type { Storage, StorageKey } from "@bramble/storage";
import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { refundAllOn } from "../credits";
import { filmPrice } from "../credits/prices";
import { describeFailure, logFailure } from "../failure";
import {
    recordGenerationEvent,
    type GenerationOutcome,
} from "../generation-events";
import { widenSensitivities } from "../household";
import { notifyFilm } from "../notify";
import { postGenerationGate } from "../safety";
import { FILM_STAGES, filmLocation } from "./generateFilm";
import {
    PROGRESS_TTL_SECONDS,
    generationLimits,
    nonRetryingStep,
} from "./generateStory";
import { pipeline } from "./pipeline";
import { renderRejected, stitch, type ClipUnit } from "./stitch";
import { GateRejectedError } from "./writePage";

/**
 * Animating a Film (SM19, ADR 0014): from the Guardian pressing Animate to
 * a Film waiting at review.
 *
 * Per Shot, Narration first — its words spoken in the Blueprint's Voice and
 * measured, because the clip-length rule turns that measurement into the
 * length the clip is paid for (a line too long for the ceiling is rewritten
 * shorter once and spoken again). Then the video role animates the still
 * by its Motion Note alone: the model is never given words. The stitcher
 * scales every clip to the Format's frame, lays its Narration as the only
 * sound, and joins the Shots behind the Cover, which stays a still with
 * the typeset title and a Camera Move, as a Film's Pages were joined.
 *
 * The cut is kept in the private bucket and the Story waits at review; the
 * `film` row is written only when the Guardian accepts it. Nothing here is
 * ever watermarked: a generated Film cannot be reached on sign-up Credits.
 *
 * Any Shot refused or failed after the role's own retries fails the
 * animation whole (SM21 replaces this with a per-Shot fallback): the
 * Animate charge is refunded in full, the Storyboard charge stays, and the
 * Story returns to Storyboard. Every Shot keeps what it already made, so
 * pressing Animate again pays the video model only for what is missing.
 */

export type AnimateFilmServices = {
    db: Database;
    ai: Ai;
    storage: Storage;
    cache: Cache;
    stitcher: Stitcher;
    notify?: { email: Email; baseUrl: string } | undefined;
};

/** How long fal is given to fetch a still from the private bucket. */
const STILL_URL_TTL_SECONDS = 60 * 60;

/** One Shot as the animation finds it. JSON-safe: it crosses steps. */
type PlannedShot = {
    pageId: string;
    shotNumber: number;
    text: string;
    stillKey: string;
    motionNote: string;
    narrationKey: string | null;
    narrationSeconds: number | null;
    clipKey: string | null;
    clipSeconds: number | null;
};

type AnimatePlan = {
    /**
     * Where the Story was when the run began. Anything but `animating`
     * means a re-run after it settled: nothing to do.
     */
    status: "animating" | "film_review" | "storyboard";
    childId: string;
    title: string | null;
    dedication: string | null;
    coverKey: string | null;
    settings: StorySettings;
    voice: string;
    ambience: boolean;
    sensitivities: Sensitivities;
    video: BoundVideoModel;
    shots: PlannedShot[];
};

/** What a Shot's Narration came to, and the clip length it buys. */
type Narrated = {
    text: string;
    narrationKey: string;
    narrationSeconds: number;
    clipSeconds: number;
};

async function loadAnimatePlan(
    db: Database,
    ai: Ai,
    storyId: string,
): Promise<AnimatePlan> {
    const [row] = await db
        .select({ story, sensitivities: profileVersion.sensitivities })
        .from(story)
        .innerJoin(
            profileVersion,
            eq(profileVersion.id, story.profileVersionId),
        )
        .where(eq(story.id, storyId))
        .limit(1);
    if (!row) throw renderRejected(`Story ${storyId} not found`);
    const found = row.story;
    if (found.form !== "film") {
        throw renderRejected(`Story ${storyId} is a ${found.form}, not a Film`);
    }
    const voice = found.blueprint?.voice;
    if (!voice) throw renderRejected(`Film Story ${storyId} has no Voice`);

    const pages = await db
        .select()
        .from(page)
        .where(eq(page.storyId, storyId))
        .orderBy(asc(page.pageNumber));
    const shots = pages.map((shot): PlannedShot => {
        if (!shot.artKey || !shot.motionNote) {
            throw renderRejected(
                `Shot ${shot.pageNumber} of ${storyId} has no still or Motion Note`,
            );
        }
        return {
            pageId: shot.id,
            shotNumber: shot.pageNumber,
            text: shot.text,
            stillKey: shot.artKey,
            motionNote: shot.motionNote,
            narrationKey: shot.filmContent?.narrationKey ?? null,
            narrationSeconds: shot.filmContent?.narrationSeconds ?? null,
            clipKey: shot.filmContent?.clipKey ?? null,
            clipSeconds: shot.filmContent?.clipSeconds ?? null,
        };
    });
    if (shots.length === 0) {
        throw renderRejected(`Film Story ${storyId} has no Shots`);
    }

    if (
        found.status !== "animating" &&
        found.status !== "film_review" &&
        found.status !== "storyboard"
    ) {
        throw renderRejected(`Film Story ${storyId} is ${found.status}`);
    }
    return {
        status: found.status,
        childId: found.childId,
        title: found.title,
        dedication: found.dedication,
        coverKey: found.coverKey,
        settings: resolveStorySettings(found.blueprint?.settings),
        voice,
        ambience: found.blueprint?.ambience !== false,
        sensitivities: await widenSensitivities(
            db,
            found.childId,
            row.sensitivities,
        ),
        video: ai.video.bound("video.motion"),
        shots,
    };
}

/**
 * A line shorter than the one that ran past the ceiling: one text call,
 * gated like every line a Child hears, asked for in proportion to how far
 * over it ran.
 */
async function rewriteShorter(
    ai: Ai,
    input: { text: string; seconds: number; sensitivities: Sensitivities },
    ctx: { requestId: string },
): Promise<string> {
    const budget = MAX_CLIP_SECONDS - SHOT_TAIL_SECONDS;
    const words = Math.max(
        4,
        Math.floor((shotWordCount(input.text) * budget) / input.seconds),
    );
    const { value } = await ai.text.generate(
        {
            role: "text.bulk",
            schema: z.object({ text: z.string().trim().min(1) }),
            prompt: [
                "This line from a short film for a child runs too long when read aloud:",
                input.text,
                "",
                `Say the same moment in ${words} words or fewer. Keep every name, the tense and the meaning; drop nothing a child needs to follow it. Return only the new line.`,
            ].join("\n"),
        },
        ctx,
    );
    const verdict = await postGenerationGate(
        ai,
        { text: value.text, sensitivities: input.sensitivities },
        ctx,
    );
    if (!verdict.ok) throw new GateRejectedError(verdict.reason);
    return value.text;
}

/**
 * Adds to a Shot's Film content without reading it first, so its steps
 * never overwrite each other's half, whichever lands last.
 */
function patchShot(
    db: Database,
    pageId: string,
    patch: Record<string, unknown>,
) {
    return db
        .update(page)
        .set({
            filmContent: sql`coalesce(${page.filmContent}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`,
        })
        .where(eq(page.id, pageId));
}

export async function runAnimateFilm(
    services: AnimateFilmServices,
    payload: EventPayload<"film/animate">,
    runnerStep: StepRunner,
    concurrency: number | GenerationConcurrency,
): Promise<{ storyId: string; status: "film_review" | "storyboard" }> {
    const { db, ai, storage, cache, stitcher } = services;
    const { storyId, requestId } = payload;
    const step = nonRetryingStep(runnerStep);
    const limits = generationLimits(concurrency);

    let plan: AnimatePlan | undefined;
    /** One audit row per animation, success or failure (S15). */
    const audit = (outcome: GenerationOutcome, outputs?: unknown) =>
        plan
            ? recordGenerationEvent(db, {
                  requestId,
                  childId: plan.childId,
                  kind: "film_animate",
                  inputs: { storyId },
                  outputs,
                  outcome,
              })
            : Promise.resolve(null);

    try {
        plan = (await step.run("load", () =>
            loadAnimatePlan(db, ai, storyId),
        )) as AnimatePlan;
        const loaded = plan;
        // Re-run after it settled: the cut is made, or was given up on.
        if (loaded.status !== "animating") {
            return { storyId, status: loaded.status };
        }

        const { childId, settings, video } = loaded;
        const { format, mood } = settings;
        const shotCount = loaded.shots.length;
        // Per Shot a Narration and a clip; the Cover's frame; a cut per
        // Shot and the Cover's; then assemble and probe.
        const total = shotCount * 2 + 1 + (shotCount + 1) + 2;
        let done = 0;
        const advance = (state: string, message: string) => {
            done += 1;
            return cache.publishProgress(
                storyId,
                {
                    state,
                    ratio: Math.min(done / total, 0.99),
                    message,
                    terminal: false,
                },
                PROGRESS_TTL_SECONDS,
            );
        };

        /** One Shot's Narration, measured, and the clip length it buys. */
        const narrate = async (shot: PlannedShot): Promise<Narrated> => {
            if (
                shot.narrationKey &&
                shot.narrationSeconds !== null &&
                shot.clipSeconds !== null
            ) {
                return {
                    text: shot.text,
                    narrationKey: shot.narrationKey,
                    narrationSeconds: shot.narrationSeconds,
                    clipSeconds: shot.clipSeconds,
                };
            }
            const speak = (text: string) =>
                ai.speak(
                    { role: "audio.narration", voice: loaded.voice, text },
                    { requestId },
                );
            let text = shot.text;
            let spoken = await speak(text);
            let length = clipLength({
                narrationSeconds: spoken.durationSeconds,
                lengths: video.lengths,
            });
            if (length.rewrite) {
                text = await rewriteShorter(
                    ai,
                    {
                        text,
                        seconds: spoken.durationSeconds,
                        sensitivities: loaded.sensitivities,
                    },
                    { requestId },
                );
                spoken = await speak(text);
                length = clipLength({
                    narrationSeconds: spoken.durationSeconds,
                    lengths: video.lengths,
                });
            }
            const stored = await storage.put(
                "private",
                filmLocation(childId, storyId, `narration-${shot.shotNumber}`),
                "mp3",
                spoken.bytes,
                { contentType: spoken.mimeType },
            );
            await db.batch([
                db.update(page).set({ text }).where(eq(page.id, shot.pageId)),
                patchShot(db, shot.pageId, {
                    narrationKey: stored.key,
                    narrationSeconds: spoken.durationSeconds,
                    clipSeconds: length.seconds,
                }),
            ]);
            await advance(
                FILM_STAGES.narrating,
                `narration ${shot.shotNumber} of ${shotCount}`,
            );
            return {
                text,
                narrationKey: stored.key,
                narrationSeconds: spoken.durationSeconds,
                clipSeconds: length.seconds,
            };
        };

        /** One Shot's clip: the still and its Motion Note, nothing else. */
        const animate = async (
            shot: PlannedShot,
            seconds: number,
        ): Promise<string> => {
            if (shot.clipKey && shot.clipSeconds === seconds) {
                return shot.clipKey;
            }
            const clip = await ai.video.generate(
                {
                    role: "video.motion",
                    startImageUrl: await storage.signedUrl(
                        "private",
                        shot.stillKey as StorageKey,
                        STILL_URL_TTL_SECONDS,
                    ),
                    motionNote: shot.motionNote,
                    seconds,
                    resolution: video.resolution,
                    destination: filmLocation(
                        childId,
                        storyId,
                        `animation-${shot.shotNumber}`,
                    ),
                },
                { requestId },
            );
            await patchShot(db, shot.pageId, { clipKey: clip.key });
            await advance(
                FILM_STAGES.animating,
                `shot ${shot.shotNumber} of ${shotCount}`,
            );
            return clip.key;
        };

        // Speaking and animating answer to different providers: two lanes,
        // and a Shot's clip starts the moment its Narration is measured.
        const { lane, settle } = pipeline(step, {
            speak: limits.text,
            animate: limits.image,
        });
        const speakStep = lane("speak");
        const animateStep = lane("animate");
        const shotUnits = new Map<number, ClipUnit & { text: string }>();
        await settle(
            loaded.shots.map((shot) => async () => {
                const narrated = (await speakStep(
                    `narration-${shot.shotNumber}`,
                    () => narrate(shot),
                )) as Narrated;
                const clipKey = (await animateStep(
                    `animation-${shot.shotNumber}`,
                    () => animate(shot, narrated.clipSeconds),
                )) as string;
                shotUnits.set(shot.shotNumber, {
                    id: shot.shotNumber,
                    text: narrated.text,
                    clipKey,
                    narrationKey: narrated.narrationKey,
                    // The clip is paid for by the second and capped; a
                    // Narration that still runs past it holds the last
                    // frame rather than being cut off.
                    seconds: Math.max(
                        narrated.clipSeconds,
                        narrated.narrationSeconds + SHOT_TAIL_SECONDS,
                    ),
                });
            }),
        );

        // The Cover: a still with the typeset title, never watermarked.
        const coverFrameKey = (await step.run("cover-frame", async () => {
            const art = loaded.coverKey
                ? ((await storage.get("private", loaded.coverKey as StorageKey))
                      ?.body ?? null)
                : null;
            const png = await bakeFrame(
                {
                    kind: "cover",
                    title: loaded.title ?? "A Story",
                    dedication: loaded.dedication,
                    art,
                },
                format,
                { watermark: false },
            );
            const stored = await storage.put(
                "private",
                filmLocation(childId, storyId, "cover-frame"),
                "png",
                png,
                { contentType: "image/png" },
            );
            await advance(FILM_STAGES.filming, "cover");
            return stored.key;
        })) as string;

        const shots = loaded.shots.map((shot) => {
            const unit = shotUnits.get(shot.shotNumber);
            if (!unit) throw new Error(`Shot ${shot.shotNumber} was not cut`);
            return unit;
        });
        const cut = await stitch({ storage, stitcher }, step, {
            clips: [
                {
                    id: "cover",
                    frameKey: coverFrameKey,
                    narrationKey: null,
                    seconds: COVER_SECONDS,
                    move: cameraMove({
                        pageIndex: 0,
                        pageCount: shotCount,
                        mood,
                        isCover: true,
                    }),
                },
                ...shots,
            ],
            format,
            ambience: () =>
                loaded.ambience ? readAmbience(mood) : Promise.resolve(null),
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
            concurrency: limits.image,
            onProgress: (message) => advance(FILM_STAGES.filming, message),
        });

        // The cut waits for the Guardian. The `film` row is written only
        // when they accept it.
        await step.run("review", async () => {
            await db
                .update(story)
                .set({
                    status: "film_review",
                    filmContent: {
                        coverFrameKey,
                        excluded: ["parent_letter"],
                        cut,
                    },
                })
                .where(eq(story.id, storyId));
            await audit("succeeded", {
                durationSeconds: cut.durationSeconds,
                shots: shotCount,
                format,
                video: video.model,
            });
            await cache.publishProgress(
                storyId,
                { state: "completed", ratio: 1, terminal: true },
                PROGRESS_TTL_SECONDS,
            );
        });

        if (services.notify) {
            const { email, baseUrl } = services.notify;
            await step.run("notify", () =>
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
                                    reason: "The film is ready to watch; the email about it was not sent.",
                                    code: "internal",
                                    retryable: false,
                                    detail,
                                },
                            ),
                    },
                    storyId,
                    { ready: true },
                ),
            );
        }
        return { storyId, status: "film_review" };
    } catch (error) {
        const failure = describeFailure(error);
        logFailure("film/animate", { requestId, storyId }, failure);

        // The Animate charge comes back in full with the move back to
        // Storyboard; the Storyboard charge stays, as the Storyboard does.
        await step.run("return-to-storyboard", async () => {
            const [row] = await db
                .select({ kind: story.kind })
                .from(story)
                .where(eq(story.id, storyId));
            await refundAllOn(
                db,
                storyId,
                [
                    db
                        .update(story)
                        .set({ status: "storyboard" })
                        .where(eq(story.id, storyId)),
                ],
                filmPrice(row?.kind ?? "short").animate,
            );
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
        return { storyId, status: "storyboard" };
    }
}
