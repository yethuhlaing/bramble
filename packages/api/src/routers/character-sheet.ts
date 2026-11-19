import { characterSheet } from "@cartoon/db/schema/character-sheet";
import { profileVersion } from "@cartoon/db/schema/child";
import type { Storage, StorageKey } from "@cartoon/storage";
import { HOUSE_STYLE } from "@cartoon/story";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { router } from "../index";
import { childProcedure } from "../procedures/child";

/**
 * The Character Sheet: the ONE reference image of the Hero, generated from
 * the Profile Version's declared traits and reused on every Page of every
 * Book (that reuse is what makes the Series feel continuous).
 *
 * ADR 0005: there is no upload path. The inputs here are strict objects that
 * accept a `childId` and nothing else, so an `image`/`photo` key is a
 * validation error, and the prompt is built from traits alone.
 */

type ProfileVersionRow = typeof profileVersion.$inferSelect;
type CharacterSheetRow = typeof characterSheet.$inferSelect;

/**
 * Mobility aids, hearing aids, prosthetics, birthmarks and feeding tubes are
 * first-class: when declared, they are named in the prompt as part of who the
 * Hero is, never retouched away.
 */
function characterSheetPrompt(version: ProfileVersionRow): string {
    const a = version.appearance;
    const traits = [
        `${a.skinTone} skin`,
        `${a.hairLength} ${a.hairTexture} ${a.hairColour} hair`,
        `${a.eyeColour} eyes`,
    ];
    if (a.glasses) traits.push("wearing glasses");
    if (a.freckles) traits.push("freckles");
    if (a.wheelchair) traits.push("seated in their wheelchair");
    if (a.hearingAid) traits.push("wearing a hearing aid");
    if (a.prosthetic) traits.push("with a prosthetic limb");
    if (a.birthmark) traits.push("with a visible birthmark");
    if (a.feedingTube) traits.push("with a feeding tube");

    return [
        `Character sheet for a children's picture book hero, age band ${version.ageBand}, pronouns ${version.pronouns}.`,
        `The child has ${traits.join(", ")}.`,
        "Full body, neutral pose, front and side views, plain background.",
    ].join(" ");
}

function toSheetView(row: CharacterSheetRow, storage: Storage) {
    return {
        id: row.id,
        childId: row.childId,
        profileVersionId: row.profileVersionId,
        imageKey: row.imageKey,
        imageUrl: storage.publicUrl(row.imageKey as StorageKey),
        styleLoraId: row.styleLoraId,
        createdAt: row.createdAt,
    };
}

/** ADR 0005 again: strict, so an image-ish key is rejected, not stripped. */
const sheetInput = z.strictObject({ childId: z.string().min(1) });

export const characterSheetRouter = router({
    /**
     * Generates the sheet for the Child's CURRENT Profile Version, once.
     * Calling it again returns the existing row; a Profile edit (new
     * version) mints a new sheet while old rows — and any finalised Book
     * rendered from them — stay untouched.
     */
    generate: childProcedure.input(sheetInput).mutation(async ({ ctx }) => {
        const versionId = ctx.child.currentProfileVersionId;
        if (!versionId) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        }

        const existing = await ctx.db
            .select()
            .from(characterSheet)
            .where(eq(characterSheet.profileVersionId, versionId))
            .limit(1);
        if (existing[0]) {
            return toSheetView(existing[0], ctx.storage);
        }

        const versions = await ctx.db
            .select()
            .from(profileVersion)
            .where(eq(profileVersion.id, versionId))
            .limit(1);
        const version = versions[0];
        if (!version) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        }

        const sheetId = crypto.randomUUID();
        const generated = await ctx.ai.image.generate(
            {
                role: "image.reference",
                prompt: characterSheetPrompt(version),
                destination: {
                    entityType: "character_sheet",
                    tenantId: ctx.child.id,
                    entityId: sheetId,
                    purpose: "reference",
                },
                lora: HOUSE_STYLE,
            },
            { requestId: ctx.requestId },
        );

        const inserted = await ctx.db
            .insert(characterSheet)
            .values({
                id: sheetId,
                childId: ctx.child.id,
                profileVersionId: versionId,
                imageKey: generated.key,
                styleLoraId: HOUSE_STYLE.id,
            })
            .returning();
        const row = inserted[0];
        if (!row) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        }
        return toSheetView(row, ctx.storage);
    }),

    /** The Child's current sheet — what every future Book is drawn from. */
    get: childProcedure.input(sheetInput).query(async ({ ctx }) => {
        const versionId = ctx.child.currentProfileVersionId;
        if (!versionId) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        }
        const rows = await ctx.db
            .select()
            .from(characterSheet)
            .where(eq(characterSheet.profileVersionId, versionId))
            .limit(1);
        const row = rows[0];
        if (!row) {
            throw new TRPCError({
                code: "NOT_FOUND",
                message: "Character Sheet not generated yet",
            });
        }
        return toSheetView(row, ctx.storage);
    }),
});
