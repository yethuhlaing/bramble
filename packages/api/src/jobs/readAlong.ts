import type { Ai } from "@bramble/ai";
import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import { book, type BookContent } from "@bramble/db/schema/book";
import { edition, READ_ALONG } from "@bramble/db/schema/edition";
import { story } from "@bramble/db/schema/story";
import {
    bakeFrame,
    cameraMove,
    COVER_SECONDS,
    pageSeconds,
    type FrameInput,
    type Stitcher,
} from "@bramble/film";
import { fanOut, type EventPayload, type StepRunner } from "@bramble/jobs";
import { resolveStorySettings, type Format, type Mood } from "@bramble/story";
import type { Storage, StorageKey } from "@bramble/storage";
import { and, eq } from "drizzle-orm";

import { refundAllOn } from "../credits";
import { describeFailure, logFailure } from "../failure";
import {
    recordGenerationEvent,
    type GenerationOutcome,
} from "../generation-events";
import {
    madeReadAlong,
    readAlongChannel,
    readAlongLocation,
    readAlongSubject,
} from "../read-along";
import { nonRetryingStep, PROGRESS_TTL_SECONDS } from "./generateStory";
import { renderRejected, stitchFromFrames, type ClipUnit } from "./stitch";

/**
 * The Read-Along job (SM7, ADR 0014): a finalised Book read aloud as a
 * video, in the Voice the Guardian asked for.
 *
 * Made only from the Book's frozen content — no new art and no new text:
 * one baked frame per Page with its words in the Text Well, one Narration
 * per Page in the Voice, the Cover as a Film opens on it, then the same
 * stitch a Film's Pages go through (`stitchFromFrames`). No Ambience: the
 * request carries a Voice only.
 *
 * A made Read-Along is one `edition` row, written once and never updated.
 * A failed one leaves no row, gives its charge back in full (SM14), says so
 * on its progress channel, and can be asked for again.
 */

/** What a Guardian is told when the video could not be put together. */
export const READ_ALONG_FAILURE_REASON =
    "The Read-Along did not come out right. You can ask for it again.";

export type ReadAlongServices = {
    db: Database;
    ai: Ai;
    cache: Cache;
    storage: Storage;
    stitcher: Stitcher;
};

type ReadAlongPage = {
    pageNumber: number;
    text: string;
    artKey: string | null;
    textPlacement: NonNullable<BookContent["pages"][number]["textPlacement"]>;
};

/** What the job reads, gathered once so a replayed run sees the same Book. */
type ReadAlongPlan = {
    existingEditionId: string | null;
    title: string;
    dedication: string | null;
    coverKey: string | null;
    format: Format;
    mood: Mood;
    pages: ReadAlongPage[];
};

async function loadPlan(
    db: Database,
    payload: EventPayload<"book/read-along">,
): Promise<ReadAlongPlan> {
    const [found] = await db
        .select({ book, blueprint: story.blueprint, brief: story.brief })
        .from(book)
        .innerJoin(story, eq(story.id, book.storyId))
        .where(
            and(eq(book.id, payload.bookId), eq(book.childId, payload.childId)),
        )
        .limit(1);
    if (!found) throw renderRejected(`Book ${payload.bookId} not found`);
    const content = found.book.content;
    if (content.pages.length === 0) {
        throw renderRejected(`Book ${payload.bookId} has no Pages`);
    }
    const made = await madeReadAlong(db, payload.bookId, payload.voice);
    // The Book's Format is frozen with it; its Mood, which only chooses the
    // Camera Move, is the frozen plan's.
    const settings = resolveStorySettings(
        found.blueprint?.settings ?? found.brief?.settings,
    );
    return {
        existingEditionId: made?.id ?? null,
        title: content.title ?? "A Story",
        dedication: content.dedication,
        coverKey: content.coverKey,
        format: content.format ?? "portrait",
        mood: settings.mood,
        pages: content.pages.map((p) => ({
            pageNumber: p.pageNumber,
            text: p.text,
            artKey: p.artKey,
            textPlacement: p.textPlacement ?? "bottom",
        })),
    };
}

export async function runReadAlong(
    services: ReadAlongServices,
    payload: EventPayload<"book/read-along">,
    runnerStep: StepRunner,
    concurrency: number,
): Promise<{ editionId: string | null; status: "made" | "failed" }> {
    const { db, ai, cache, storage, stitcher } = services;
    const { bookId, childId, voice, watermark, requestId } = payload;
    const step = nonRetryingStep(runnerStep);
    const channel = readAlongChannel(bookId, voice);

    /** One audit row per Read-Along, made or failed (S15). */
    const audit = (outcome: GenerationOutcome, outputs?: unknown) =>
        recordGenerationEvent(db, {
            requestId,
            childId,
            kind: "read_along",
            inputs: { bookId, voice, watermark },
            outputs,
            outcome,
        });

    const publish = (
        state: string,
        ratio: number | null,
        message?: string,
        terminal = false,
        data?: Record<string, unknown>,
    ) =>
        cache.publishProgress(
            channel,
            { state, ratio, message, terminal, data },
            PROGRESS_TTL_SECONDS,
        );

    try {
        const plan = (await step.run("load", () =>
            loadPlan(db, payload),
        )) as ReadAlongPlan;
        // Asked twice in one Voice: the one made stands, untouched.
        if (plan.existingEditionId) {
            return { editionId: plan.existingEditionId, status: "made" };
        }

        const { format, mood, pages } = plan;
        // Frames and Narration, then a clip per Page and the Cover, then
        // assemble, probe and store.
        const total = pages.length * 2 + 1 + (pages.length + 1) + 3;
        let done = 0;
        const advance = (message: string) => {
            done += 1;
            return publish("rendering", Math.min(done / total, 0.99), message);
        };
        await publish("rendering", 0, "starting");

        const art = async (key: string | null) =>
            key
                ? ((await storage.get("private", key as StorageKey))?.body ??
                  null)
                : null;
        const keep = async (
            purpose: string,
            extension: string,
            bytes: Uint8Array,
            contentType: string,
        ) =>
            (
                await storage.put(
                    "private",
                    readAlongLocation(childId, bookId, voice, purpose),
                    extension,
                    bytes,
                    { contentType },
                )
            ).key;
        const bake = async (input: FrameInput, purpose: string) =>
            keep(
                purpose,
                "png",
                await bakeFrame(input, format, { watermark }),
                "image/png",
            );

        // One frame per Page, the Page's frozen words in its Text Well.
        const frameKeys = (await fanOut(
            step,
            pages,
            { concurrency, stepId: (p) => `frame-${p.pageNumber}` },
            async (p) => {
                const key = await bake(
                    {
                        kind: "page",
                        pageNumber: p.pageNumber,
                        text: p.text,
                        textPlacement: p.textPlacement,
                        art: await art(p.artKey),
                    },
                    `frame-${p.pageNumber}`,
                );
                await advance(`frame ${p.pageNumber} of ${pages.length}`);
                return key;
            },
        )) as string[];

        // One Narration per Page: the Page's words verbatim, in the Voice.
        const narrations = (await fanOut(
            step,
            pages,
            { concurrency, stepId: (p) => `narration-${p.pageNumber}` },
            async (p) => {
                const spoken = await ai.speak(
                    { role: "audio.narration", voice, text: p.text },
                    { requestId },
                );
                const key = await keep(
                    `narration-${p.pageNumber}`,
                    "mp3",
                    spoken.bytes,
                    spoken.mimeType,
                );
                await advance(`narration ${p.pageNumber} of ${pages.length}`);
                return { key, seconds: spoken.durationSeconds };
            },
        )) as Array<{ key: string; seconds: number }>;

        // The Cover, as a Film opens on it: the title over the art, never
        // narrated.
        const coverFrameKey = (await step.run("cover-frame", async () => {
            const key = await bake(
                {
                    kind: "cover",
                    title: plan.title,
                    dedication: plan.dedication,
                    art: await art(plan.coverKey),
                },
                "cover-frame",
            );
            await advance("cover frame");
            return key;
        })) as string;

        const clips: ClipUnit[] = [
            {
                id: "cover",
                frameKey: coverFrameKey,
                narrationKey: null,
                seconds: COVER_SECONDS,
                move: cameraMove({
                    pageIndex: 0,
                    pageCount: pages.length,
                    mood,
                    isCover: true,
                }),
            },
            ...pages.map((p, index) => ({
                id: p.pageNumber,
                frameKey: frameKeys[index]!,
                narrationKey: narrations[index]!.key,
                seconds: pageSeconds({
                    narrationSeconds: narrations[index]!.seconds,
                }),
                move: cameraMove({
                    pageIndex: index,
                    pageCount: pages.length,
                    mood,
                    isCover: false,
                }),
            })),
        ];

        const { storageKey, durationSeconds } = await stitchFromFrames(
            { storage, stitcher },
            step,
            {
                clips,
                format,
                ambience: () => Promise.resolve(null),
                keep: (purpose, bytes) =>
                    keep(purpose, "mp4", bytes, "video/mp4"),
                concurrency,
                onProgress: (message) => advance(message),
            },
        );

        // Written once and never updated. Asked for twice at once in one
        // Voice, the first row stands and the second run finds it.
        const editionId = (await step.run("store", async () => {
            const [inserted] = await db
                .insert(edition)
                .values({
                    bookId,
                    medium: READ_ALONG,
                    voice,
                    durationSeconds,
                    storageKey,
                })
                .onConflictDoNothing()
                .returning({ id: edition.id });
            const id =
                inserted?.id ?? (await madeReadAlong(db, bookId, voice))?.id;
            if (!id) throw new Error(`Read-Along of ${bookId} not written`);
            await audit("succeeded", {
                editionId: id,
                durationSeconds,
                pages: pages.length,
            });
            await publish("completed", 1, undefined, true, { editionId: id });
            return id;
        })) as string;

        return { editionId, status: "made" };
    } catch (error) {
        const described = describeFailure(error);
        // A stitch that said no, or a crash, is not a model failure, and the
        // Guardian asked for a Read-Along, not a Film.
        const failure =
            described.code === "film_render" || described.code === "internal"
                ? { ...described, reason: READ_ALONG_FAILURE_REASON }
                : described;
        logFailure("book/read-along", { requestId, bookId, voice }, failure);
        await step.run("mark-failed", async () => {
            // Given back before the failure is said: a request that sees
            // it failed must find its charge refunded, or it would ride on
            // the failed attempt's. Keyed by the spend: a re-run gives
            // nothing back twice.
            await refundAllOn(db, readAlongSubject(bookId, voice), []);
            await audit("failed", {
                code: failure.code,
                detail: failure.detail,
            });
            await publish("failed", null, failure.reason, true);
        });
        return { editionId: null, status: "failed" };
    }
}
