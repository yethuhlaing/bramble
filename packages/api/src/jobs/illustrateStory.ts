import type { Ai } from "@bramble/ai";
import type { Database } from "@bramble/db";
import { characterSheet } from "@bramble/db/schema/character-sheet";
import { profileVersion } from "@bramble/db/schema/child";
import { page, story } from "@bramble/db/schema/story";
import type { Storage, StorageKey } from "@bramble/storage";
import {
    coverPrompt,
    fallbackCoverSceneNote,
    framingFor,
    illustrationPrompt,
    IMAGE_SIZE_BY_FORMAT,
    motionNoteFromScenePrompt,
    motionNoteSchema,
    resolveStorySettings,
    sceneNoteFromTextPrompt,
    sceneNoteSchema,
    stillPrompt,
    type Sensitivities,
    type StorySettings,
} from "@bramble/story";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";

import { recordGenerationEvent } from "../generation-events";
import { postGenerationGate } from "../safety";
import { GateRejectedError } from "./writePage";

/**
 * Scene art per Page and the Cover (S8, revised by ADR 0012).
 *
 * Each function here is one expensive unit of work — one image model call,
 * plus at most one small text call for a page that has no Scene Note yet —
 * so each is run as its own step by `runGenerateStory` and each can be
 * invoked alone: S9's single-Page retry is a direct call to `illustratePage`
 * with the same arguments the fan-out step uses, nothing more.
 *
 * What the illustrator is shown is the page's **Scene Note**, never its
 * words: a model shown a sentence tends to paint it, which is where the
 * gibberish lettering came from. The generic illustrator prompt forbids any
 * text and reserves the Text Well; the Story Settings append their art
 * Influences; the Scene Note is the scene.
 *
 * Likeness lives in the Character Sheet of the STORY's pinned Profile
 * Version, passed as the reference image on every call. The sheet is
 * selected by `profile_version_id`, never by the Child's current pointer, so
 * a later Profile edit cannot change how this Book looks.
 *
 * Art is Child content, so it goes to the PRIVATE bucket and is read through
 * signed URLs. Storage is content-addressed (F2): regeneration yields a new
 * key and the row is repointed; no object is ever overwritten.
 *
 * A Film's page is a Shot (SM17): the same illustrator, the same Character
 * Sheet and Scene Note, but its still is drawn edge to edge with no Text
 * Well, because the words are never printed over it.
 */

export type IllustrateServices = {
    db: Database;
    ai: Ai;
    storage: Storage;
};

type IllustrationContext = {
    storyRow: typeof story.$inferSelect;
    /** Public CDN URL of the Character Sheet, the Hero's likeness anchor. */
    referenceImageUrl: string;
    childName: string;
    settings: StorySettings;
    pageCount: number;
};

async function loadIllustrationContext(
    { db, storage }: IllustrateServices,
    storyId: string,
): Promise<IllustrationContext> {
    const [storyRow] = await db
        .select()
        .from(story)
        .where(eq(story.id, storyId))
        .limit(1);
    if (!storyRow) {
        throw new Error(`Story ${storyId} not found`);
    }
    const [sheet] = await db
        .select()
        .from(characterSheet)
        .where(eq(characterSheet.profileVersionId, storyRow.profileVersionId))
        .limit(1);
    if (!sheet) {
        throw new Error(
            "No Character Sheet exists for this Story's Profile Version; generate it first",
        );
    }
    const [pinned] = await db
        .select({ name: profileVersion.name })
        .from(profileVersion)
        .where(eq(profileVersion.id, storyRow.profileVersionId))
        .limit(1);
    const [pages] = await db
        .select({ n: count() })
        .from(page)
        .where(eq(page.storyId, storyId));
    return {
        storyRow,
        referenceImageUrl: storage.publicUrl(sheet.imageKey as StorageKey),
        childName: pinned?.name ?? "the child",
        // The Settings frozen on the Blueprint at `start`; the Brief's as a
        // fallback for a Story started before the Blueprint carried them.
        settings: resolveStorySettings(
            storyRow.blueprint?.settings ?? storyRow.brief?.settings,
            storyRow.createdAt,
        ),
        pageCount: Number(pages?.n ?? 0),
    };
}

/**
 * Illustrates exactly one Page: one `image.bulk` call anchored to the
 * Character Sheet, persisted as a storage key on the Page row. Idempotent to
 * call again — a retry or regeneration simply points the row at the freshly
 * produced key.
 *
 * A page with no Scene Note — written before Scene Notes existed, or edited
 * by a Guardian since — gets one written first, by the writer, from its
 * text. That is the one place the words are read, and they are read by a
 * text model, never an image model.
 */
export async function illustratePage(
    services: IllustrateServices,
    args: {
        storyId: string;
        pageNumber: number;
        /**
         * Retry ordinal (S9). Folded into the prompt so a regeneration asks
         * the model for a fresh take on the same scene rather than the same
         * draw again.
         */
        attempt?: number;
    },
    ctx: { requestId: string },
): Promise<{ artKey: StorageKey }> {
    const { db, ai } = services;
    const context = await loadIllustrationContext(services, args.storyId);
    const { storyRow, referenceImageUrl, settings } = context;
    const [pageRow] = await db
        .select()
        .from(page)
        .where(
            and(
                eq(page.storyId, args.storyId),
                eq(page.pageNumber, args.pageNumber),
            ),
        )
        .limit(1);
    if (!pageRow) {
        throw new Error(`Story ${args.storyId} has no page ${args.pageNumber}`);
    }

    const framing = framingFor(args.pageNumber, args.attempt ?? 0);

    let sceneNote = pageRow.sceneNote;
    if (!sceneNote) {
        const { value } = await ai.text.generate(
            {
                role: "text.bulk",
                schema: z.object({ sceneNote: sceneNoteSchema }),
                prompt: sceneNoteFromTextPrompt({
                    childName: context.childName,
                    pageNumber: args.pageNumber,
                    pageCount: context.pageCount,
                    pageText: pageRow.text,
                    framing,
                    settings,
                }),
            },
            { requestId: ctx.requestId },
        );
        sceneNote = value.sceneNote;
        await db.update(page).set({ sceneNote }).where(eq(page.id, pageRow.id));
    }

    const prompt =
        storyRow.form === "film"
            ? stillPrompt({
                  shotNumber: args.pageNumber,
                  shotCount: context.pageCount,
                  sceneNote,
                  settings,
                  framing,
                  attempt: args.attempt,
              })
            : illustrationPrompt({
                  pageNumber: args.pageNumber,
                  pageCount: context.pageCount,
                  sceneNote,
                  settings,
                  framing,
                  attempt: args.attempt,
                  textPlacement: pageRow.textPlacement,
              });
    const generated = await ai.image.generate(
        {
            role: "image.bulk",
            prompt,
            destination: {
                entityType: "story",
                tenantId: storyRow.childId,
                entityId: storyRow.id,
                purpose: `page-${args.pageNumber}`,
            },
            bucket: "private",
            size: IMAGE_SIZE_BY_FORMAT[settings.format],
            referenceImageUrls: [referenceImageUrl],
        },
        { requestId: ctx.requestId },
    );

    await db
        .update(page)
        .set({ artKey: generated.key })
        .where(eq(page.id, pageRow.id));
    await recordGenerationEvent(db, {
        requestId: ctx.requestId,
        childId: storyRow.childId,
        kind: "illustration",
        skeletonVersionId: storyRow.skeletonVersionId,
        inputs: {
            storyId: storyRow.id,
            pageNumber: args.pageNumber,
            framing,
            format: settings.format,
        },
        outputs: { artKey: generated.key },
        outcome: "succeeded",
    });

    return { artKey: generated.key };
}

/**
 * The Cover: the Hero in the story's place, one image call, persisted as
 * `story.cover_key`. The title is NOT lettered into the picture: the Cover's
 * Text Well sits at the top, and the reader and every Edition set the
 * Story's title over it, so a title edit never needs a redraw.
 */
export async function generateCover(
    services: IllustrateServices,
    args: { storyId: string },
    ctx: { requestId: string },
): Promise<{ coverKey: StorageKey }> {
    const { db, ai } = services;
    const context = await loadIllustrationContext(services, args.storyId);
    const { storyRow, referenceImageUrl, settings } = context;

    const sceneNote =
        storyRow.coverSceneNote ??
        fallbackCoverSceneNote({
            childName: context.childName,
            summary:
                storyRow.blueprint?.summary ??
                storyRow.brief?.summary ??
                storyRow.situationText ??
                "an ordinary day that turned out fine",
        });

    const generated = await ai.image.generate(
        {
            role: "image.bulk",
            prompt: coverPrompt({ sceneNote, settings }),
            destination: {
                entityType: "story",
                tenantId: storyRow.childId,
                entityId: storyRow.id,
                purpose: "cover",
            },
            bucket: "private",
            size: IMAGE_SIZE_BY_FORMAT[settings.format],
            referenceImageUrls: [referenceImageUrl],
        },
        { requestId: ctx.requestId },
    );

    await db
        .update(story)
        .set({ coverKey: generated.key })
        .where(eq(story.id, storyRow.id));
    await recordGenerationEvent(db, {
        requestId: ctx.requestId,
        childId: storyRow.childId,
        kind: "cover",
        skeletonVersionId: storyRow.skeletonVersionId,
        inputs: { storyId: storyRow.id, format: settings.format },
        outputs: { coverKey: generated.key },
        outcome: "succeeded",
    });

    return { coverKey: generated.key };
}

/**
 * A Shot's Motion Note, for one whose writer left it out (SM17): written by
 * the text model from the Scene Note its still was drawn from, never from
 * its words, and gated as every generated line is. A Shot that has one
 * already is left as it is, so a resumed run never overwrites a Guardian's
 * edit.
 */
export async function ensureMotionNote(
    services: Pick<IllustrateServices, "db" | "ai">,
    args: { storyId: string; pageNumber: number; sensitivities: Sensitivities },
    ctx: { requestId: string },
): Promise<void> {
    const { db, ai } = services;
    const [row] = await db
        .select({
            id: page.id,
            motionNote: page.motionNote,
            sceneNote: page.sceneNote,
            childName: profileVersion.name,
        })
        .from(page)
        .innerJoin(story, eq(story.id, page.storyId))
        .innerJoin(
            profileVersion,
            eq(profileVersion.id, story.profileVersionId),
        )
        .where(
            and(
                eq(page.storyId, args.storyId),
                eq(page.pageNumber, args.pageNumber),
            ),
        )
        .limit(1);
    if (!row) {
        throw new Error(`Story ${args.storyId} has no page ${args.pageNumber}`);
    }
    if (row.motionNote) return;

    const { value } = await ai.text.generate(
        {
            role: "text.bulk",
            schema: z.object({ motionNote: motionNoteSchema }),
            prompt: motionNoteFromScenePrompt({
                childName: row.childName,
                sceneNote:
                    row.sceneNote ?? "the child, in the moment of this page",
            }),
        },
        ctx,
    );
    const verdict = await postGenerationGate(
        ai,
        { text: value.motionNote, sensitivities: args.sensitivities },
        ctx,
    );
    if (!verdict.ok) {
        throw new GateRejectedError(verdict.reason);
    }
    await db
        .update(page)
        .set({ motionNote: value.motionNote })
        .where(eq(page.id, row.id));
}
