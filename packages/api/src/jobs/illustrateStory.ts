import type { Ai } from "@bramble/ai";
import type { Database } from "@bramble/db";
import { characterSheet } from "@bramble/db/schema/character-sheet";
import { page, scenario, story } from "@bramble/db/schema/story";
import type { Storage, StorageKey } from "@bramble/storage";
import { HOUSE_STYLE } from "@bramble/story";
import { and, eq } from "drizzle-orm";

import { recordGenerationEvent } from "../generation-events";

/**
 * Scene art per Page and the Cover (S8).
 *
 * Each function here is one expensive unit of work — exactly one image model
 * call — so each is run as its own step by `runGenerateStory` and each can be
 * invoked alone: S9's single-Page retry is a direct call to `illustratePage`
 * with the same arguments the fan-out step uses, nothing more.
 *
 * Likeness lives in two anchors on every call: the Character Sheet of the
 * STORY's pinned Profile Version as the reference image, and the House Style
 * LoRA. The sheet is selected by `profile_version_id`, never by the Child's
 * current pointer, so a later Profile edit cannot change how this Book looks.
 *
 * Art is Child content, so it goes to the PRIVATE bucket and is read through
 * signed URLs. Storage is content-addressed (F2): regeneration yields a new
 * key and the row is repointed; no object is ever overwritten.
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
    return {
        storyRow,
        referenceImageUrl: storage.publicUrl(sheet.imageKey as StorageKey),
    };
}

/**
 * Illustrates exactly one Page: one `image.bulk` call anchored to the
 * Character Sheet and the House Style, persisted as a storage key on the
 * Page row. Idempotent to call again — a retry or regeneration simply points
 * the row at the freshly produced key.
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
    const { storyRow, referenceImageUrl } = await loadIllustrationContext(
        services,
        args.storyId,
    );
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

    const generated = await ai.image.generate(
        {
            role: "image.bulk",
            prompt: [
                `Scene illustration for Page ${args.pageNumber} of a children's picture book.`,
                ...(args.attempt
                    ? [
                          `This is take ${args.attempt + 1} of this scene: compose it freshly.`,
                      ]
                    : []),
                "The Hero must look exactly like the child in the reference Character Sheet.",
                `Scene: ${pageRow.text}`,
            ].join(" "),
            destination: {
                entityType: "story",
                tenantId: storyRow.childId,
                entityId: storyRow.id,
                purpose: `page-${args.pageNumber}`,
            },
            bucket: "private",
            referenceImageUrls: [referenceImageUrl],
            lora: HOUSE_STYLE,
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
        inputs: { storyId: storyRow.id, pageNumber: args.pageNumber },
        outputs: { artKey: generated.key },
        outcome: "succeeded",
    });

    return { artKey: generated.key };
}

/**
 * The Cover: the title and Hero art, one image call, persisted as
 * `story.cover_key`. The title is the Story's generated title (S6); the
 * Scenario's title is the fallback for a Story that has none yet.
 */
export async function generateCover(
    services: IllustrateServices,
    args: { storyId: string },
    ctx: { requestId: string },
): Promise<{ coverKey: StorageKey }> {
    const { db, ai } = services;
    const { storyRow, referenceImageUrl } = await loadIllustrationContext(
        services,
        args.storyId,
    );
    /**
     * The Cover is lettered with the Story's own title once generation has
     * written one. Before that, the Blueprint's working title is the best
     * name this book has — it is what the Guardian confirmed, and under ADR
     * 0009 it is about this child rather than about a catalogue entry. The
     * Template's title is the last resort, for a Story that began from one.
     */
    let title = storyRow.title ?? storyRow.blueprint?.title ?? null;
    if (!title && storyRow.scenarioId) {
        const [scenarioRow] = await db
            .select({ title: scenario.title })
            .from(scenario)
            .where(eq(scenario.id, storyRow.scenarioId))
            .limit(1);
        title = scenarioRow?.title ?? null;
    }
    title ??= "A story for you";

    const generated = await ai.image.generate(
        {
            role: "image.bulk",
            prompt: [
                `Cover of a children's picture book titled "${title}", with the title lettered prominently.`,
                "The Hero on the cover must look exactly like the child in the reference Character Sheet.",
            ].join(" "),
            destination: {
                entityType: "story",
                tenantId: storyRow.childId,
                entityId: storyRow.id,
                purpose: "cover",
            },
            bucket: "private",
            referenceImageUrls: [referenceImageUrl],
            lora: HOUSE_STYLE,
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
        inputs: { storyId: storyRow.id, title },
        outputs: { coverKey: generated.key },
        outcome: "succeeded",
    });

    return { coverKey: generated.key };
}
