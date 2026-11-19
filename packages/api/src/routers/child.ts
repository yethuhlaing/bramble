import type { Database } from "@cartoon/db";
import {
    child,
    guardianship,
    profileVersion,
    type ChildSensitivities,
    type ChildWorldDetails,
} from "@cartoon/db/schema/child";
import { ageBandSchema, READING_LEVELS } from "@cartoon/story";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure, router } from "../index";
import { childProcedure } from "../procedures/child";
import { purgeChildStorage } from "../purge";

/**
 * The Child's Profile, as a Guardian builds it once and never again.
 *
 * ADR 0002: editing never mutates. An update writes a new Profile Version
 * and moves the Child's pointer; a Story stays pinned to the version it was
 * generated from.
 *
 * ADR 0005: no field accepts an image. Every object schema is strict, so an
 * unexpected `photo`/`imageUrl` key is a validation error, not dead weight.
 */

/**
 * ADR 0003: Age Band picks the Skeleton and how the Hero is drawn.
 * The canonical values live in @cartoon/story (AGE_BANDS/ageBandSchema);
 * this router validates against that single source.
 */
export { AGE_BANDS, ageBandSchema } from "@cartoon/story";

/**
 * ADR 0003: Reading Level is a generation parameter, independent of age.
 * Canonical in @cartoon/story (S5), like AGE_BANDS; re-exported here.
 */
export { READING_LEVELS, readingLevelSchema } from "@cartoon/story";

/** Drives the Supporting Cast. Never assumes a mother and a father. */
export const FAMILY_STRUCTURES = [
    "single_parent",
    "two_mums",
    "two_dads",
    "grandparent_raised",
    "foster",
    "blended",
] as const;

const AppearanceSchema = z.strictObject({
    skinTone: z.string().min(1).max(64),
    hairColour: z.string().min(1).max(64),
    hairTexture: z.string().min(1).max(64),
    hairLength: z.string().min(1).max(64),
    eyeColour: z.string().min(1).max(64),
    glasses: z.boolean().default(false),
    freckles: z.boolean().default(false),
    wheelchair: z.boolean().default(false),
    hearingAid: z.boolean().default(false),
    prosthetic: z.boolean().default(false),
    birthmark: z.boolean().default(false),
    feedingTube: z.boolean().default(false),
});

const WorldDetailsSchema = z.strictObject({
    siblings: z
        .array(
            z.strictObject({
                name: z.string().min(1).max(100),
                age: z.number().int().min(0).max(30),
            }),
        )
        .optional(),
    pets: z
        .array(
            z.strictObject({
                name: z.string().min(1).max(100),
                species: z.string().min(1).max(64),
            }),
        )
        .optional(),
    comfortObject: z.string().max(200).optional(),
    bestFriend: z.string().max(100).optional(),
    favouriteColour: z.string().max(64).optional(),
    favouriteAnimal: z.string().max(64).optional(),
    favouriteFood: z.string().max(64).optional(),
});

const SensitivitiesSchema = z.strictObject({
    topicsToAvoid: z.array(z.string().min(1).max(200)).default([]),
    wordsToAvoid: z.array(z.string().min(1).max(100)).default([]),
    knownTriggers: z.array(z.string().min(1).max(200)).default([]),
});

const EMPTY_WORLD: ChildWorldDetails = {};
const EMPTY_SENSITIVITIES: ChildSensitivities = {
    topicsToAvoid: [],
    wordsToAvoid: [],
    knownTriggers: [],
};

export const ProfileInput = z.strictObject({
    name: z.string().min(1).max(100),
    namePronunciation: z.string().max(200).nullish(),
    ageBand: ageBandSchema,
    readingLevel: z.enum(READING_LEVELS),
    pronouns: z.string().min(1).max(50),
    appearance: AppearanceSchema,
    worldDetails: WorldDetailsSchema.default(EMPTY_WORLD),
    familyStructure: z.enum(FAMILY_STRUCTURES),
    sensitivities: SensitivitiesSchema.default(EMPTY_SENSITIVITIES),
});

type ChildRow = typeof child.$inferSelect;
type ProfileVersionRow = typeof profileVersion.$inferSelect;

/** What the builder, switcher and avatar preview all render from. */
function toChildView(childRow: ChildRow, version: ProfileVersionRow) {
    return {
        id: childRow.id,
        profileVersionId: version.id,
        name: version.name,
        namePronunciation: version.namePronunciation,
        ageBand: version.ageBand,
        readingLevel: version.readingLevel,
        pronouns: version.pronouns,
        appearance: version.appearance,
        worldDetails: version.worldDetails,
        familyStructure: version.familyStructure,
        sensitivities: version.sensitivities,
        createdAt: childRow.createdAt,
    };
}

async function currentVersionOf(
    db: Database,
    childRow: ChildRow,
): Promise<ProfileVersionRow> {
    if (!childRow.currentProfileVersionId) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    }
    const rows = await db
        .select()
        .from(profileVersion)
        .where(eq(profileVersion.id, childRow.currentProfileVersionId))
        .limit(1);
    const version = rows[0];
    if (!version) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    }
    return version;
}

export const childRouter = router({
    /** Creating a Child creates exactly one Guardianship for the creator. */
    create: protectedProcedure
        .input(ProfileInput)
        .mutation(async ({ ctx, input }) => {
            // neon-http has no interactive transactions; db.batch is one
            // HTTP transaction, so ids are generated up front.
            const childId = crypto.randomUUID();
            const versionId = crypto.randomUUID();

            await ctx.db.batch([
                ctx.db.insert(child).values({ id: childId }),
                ctx.db.insert(profileVersion).values({
                    id: versionId,
                    childId,
                    ...input,
                }),
                ctx.db.insert(guardianship).values({
                    id: crypto.randomUUID(),
                    childId,
                    guardianId: ctx.session.user.id,
                }),
                ctx.db
                    .update(child)
                    .set({ currentProfileVersionId: versionId })
                    .where(eq(child.id, childId)),
            ]);

            const rows = await ctx.db
                .select()
                .from(child)
                .where(eq(child.id, childId))
                .limit(1);
            const childRow = rows[0];
            if (!childRow) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
            }
            return toChildView(
                childRow,
                await currentVersionOf(ctx.db, childRow),
            );
        }),

    get: childProcedure.query(async ({ ctx }) => {
        return toChildView(
            ctx.child,
            await currentVersionOf(ctx.db, ctx.child),
        );
    }),

    /**
     * Writes a new Profile Version and moves the Child's pointer (ADR 0002).
     * Omitted fields carry over, so Age Band and Reading Level change
     * independently (ADR 0003).
     */
    update: childProcedure
        // Strip-mode at the top level so the merged `childId` from
        // childProcedure passes; the nested trait objects stay strict.
        .input(z.object(ProfileInput.shape).partial())
        .mutation(async ({ ctx, input }) => {
            const current = await currentVersionOf(ctx.db, ctx.child);

            const { childId: _childId, ...patch } = input;
            const next: Record<string, unknown> = {};
            for (const [key, value] of Object.entries(patch)) {
                if (value !== undefined) {
                    next[key] = value;
                }
            }

            const versionId = crypto.randomUUID();
            await ctx.db.batch([
                ctx.db.insert(profileVersion).values({
                    id: versionId,
                    childId: ctx.child.id,
                    name: current.name,
                    namePronunciation: current.namePronunciation,
                    ageBand: current.ageBand,
                    readingLevel: current.readingLevel,
                    pronouns: current.pronouns,
                    appearance: current.appearance,
                    worldDetails: current.worldDetails,
                    familyStructure: current.familyStructure,
                    sensitivities: current.sensitivities,
                    ...next,
                }),
                ctx.db
                    .update(child)
                    .set({ currentProfileVersionId: versionId })
                    .where(eq(child.id, ctx.child.id)),
            ]);

            const updated = {
                ...ctx.child,
                currentProfileVersionId: versionId,
            };
            return toChildView(
                updated,
                await currentVersionOf(ctx.db, updated),
            );
        }),

    /** Every Child the caller guards — the switcher's data. */
    list: protectedProcedure.query(async ({ ctx }) => {
        const rows = await ctx.db
            .select({ child, version: profileVersion })
            .from(guardianship)
            .innerJoin(child, eq(child.id, guardianship.childId))
            .innerJoin(
                profileVersion,
                eq(profileVersion.id, child.currentProfileVersionId),
            )
            .where(eq(guardianship.guardianId, ctx.session.user.id))
            .orderBy(child.createdAt);

        return rows.map((row) => toChildView(row.child, row.version));
    }),

    /**
     * One action, full purge (ADR 0001, S15): stored objects go first, by
     * prefix delete per entity type; then the `child` row, whose FK cascades
     * remove the Guardianships, every Profile Version and everything a later
     * ticket hangs off the Child. Storage first, so a failure never leaves
     * orphaned objects with no row pointing at them being re-deletable.
     */
    delete: childProcedure.mutation(async ({ ctx }) => {
        await purgeChildStorage(ctx.storage, ctx.child.id);
        await ctx.db.delete(child).where(eq(child.id, ctx.child.id));
        return { deleted: true as const };
    }),
});
