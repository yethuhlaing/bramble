import type { Database } from "@bramble/db";
import { userPreferences } from "@bramble/db/schema/preferences";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure, router } from "../index";

/**
 * What a Guardian has told us about how the product should behave — as
 * distinct from what they have told us about a Child.
 *
 * ADR 0011: the two avoid lists are unioned into a Child's own and can only
 * lengthen them. Nothing here sets a generation parameter, and nothing here
 * overrides a Profile.
 */

/** What every reader gets when a Guardian has never opened Settings. */
export type Preferences = {
    alwaysAvoidTopics: string[];
    alwaysAvoidWords: string[];
    notifyStoryReady: boolean;
};

export function defaultPreferences(): Preferences {
    return {
        alwaysAvoidTopics: [],
        alwaysAvoidWords: [],
        notifyStoryReady: true,
    };
}

/**
 * One entry per line, trimmed, blanks dropped, duplicates removed. These
 * lists are unioned into a prompt constraint, and "hospitals" twice over is
 * noise in a place where every token is paid for.
 */
const avoidList = z
    .array(z.string().min(1).max(200))
    .max(50)
    .transform((entries) => [
        ...new Set(
            entries.map((entry) => entry.trim()).filter((e) => e.length > 0),
        ),
    ]);

export const householdAvoidSchema = z.strictObject({
    alwaysAvoidTopics: avoidList,
    alwaysAvoidWords: avoidList,
});

const notificationsSchema = z.strictObject({
    notifyStoryReady: z.boolean(),
});

/**
 * Read a Guardian's preferences, falling back to the defaults rather than
 * requiring a row. Exported because the generation path needs it from
 * outside a tRPC call (ADR 0011: that is the one other reader).
 */
export async function readPreferences(
    db: Database,
    userId: string,
): Promise<Preferences> {
    const rows = await db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, userId))
        .limit(1);

    const row = rows[0];
    if (!row) return defaultPreferences();

    return {
        alwaysAvoidTopics: row.alwaysAvoidTopics,
        alwaysAvoidWords: row.alwaysAvoidWords,
        notifyStoryReady: row.notifyStoryReady,
    };
}

export const preferencesRouter = router({
    get: protectedProcedure.query(({ ctx }) =>
        readPreferences(ctx.db, ctx.session.user.id),
    ),

    /**
     * ADR 0011. Saving these changes what generation *adds* to every Child's
     * avoid lists from now on. It touches no existing Profile Version, writes
     * none, and cannot shorten a Child's own list.
     */
    setHouseholdAvoid: protectedProcedure
        .input(householdAvoidSchema)
        .mutation(async ({ ctx, input }) => {
            await upsert(ctx.db, ctx.session.user.id, input);
            return { saved: true as const };
        }),

    setNotifications: protectedProcedure
        .input(notificationsSchema)
        .mutation(async ({ ctx, input }) => {
            await upsert(ctx.db, ctx.session.user.id, input);
            return { saved: true as const };
        }),
});

/**
 * One row per Guardian, created on first save. Written as an upsert rather
 * than a read-then-branch so two tabs saving at once cannot race into a
 * duplicate-key error.
 */
async function upsert(
    db: Database,
    userId: string,
    patch: Partial<typeof userPreferences.$inferInsert>,
): Promise<void> {
    await db
        .insert(userPreferences)
        .values({ userId, ...patch })
        .onConflictDoUpdate({
            target: userPreferences.userId,
            set: patch,
        });
}
