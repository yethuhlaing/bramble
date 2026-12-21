import type { Database } from "@bramble/db";
import { user } from "@bramble/db/schema/auth";
import { child, guardianship } from "@bramble/db/schema/child";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { purchaseGrantFor, summary as creditSummary } from "../credits";
import { labelHistory } from "../credits/history";
import { protectedProcedure, router } from "../index";
import { purgeChildStorage } from "../purge";

/**
 * Split the Children this Guardian looks after into the ones that would be
 * left with nobody (`orphaned`) and the ones another Guardian would keep
 * (`shared`).
 *
 * One read for the caller's Guardianships, then one read for every
 * Guardianship on those Children — not one read per Child. A Child that
 * comes back with a Guardian who is not the caller has somebody else on it.
 *
 * Shared by `summary` and `delete` so the sentence a Guardian confirms and
 * the work that then happens can never be computed two different ways.
 */
async function partitionChildren(
    db: Database,
    userId: string,
): Promise<{ orphaned: string[]; shared: Set<string> }> {
    const mine = await db
        .select({ childId: guardianship.childId })
        .from(guardianship)
        .where(eq(guardianship.guardianId, userId));

    const childIds = mine.map((row) => row.childId);
    const shared = new Set<string>();

    if (childIds.length > 0) {
        const everyone = await db
            .select({
                childId: guardianship.childId,
                guardianId: guardianship.guardianId,
            })
            .from(guardianship)
            .where(inArray(guardianship.childId, childIds));

        for (const row of everyone) {
            if (row.guardianId !== userId) shared.add(row.childId);
        }
    }

    return {
        orphaned: childIds.filter((id) => !shared.has(id)),
        shared,
    };
}

/**
 * The Guardian's own account, as opposed to the Children on it.
 *
 * Everything else in the API is scoped to a Child (ADR 0001: the Child is the
 * root). This router owns the one thing that is not: the account itself, and
 * leaving.
 */
export const accountRouter = router({
    /**
     * What closing this account would actually do, counted rather than
     * guessed: how many Children would go, and how many would stay because
     * somebody else guards them too.
     *
     * The closing confirmation is specific ("all 3 children") instead of
     * vague ("your data"), and specific means it has to be true. Today every
     * Child has exactly one Guardian, so `handedOver` is always zero — this
     * query exists so that stays correct on the day Guardianship transfer
     * lands, rather than the screen quietly starting to lie.
     */
    summary: protectedProcedure.query(async ({ ctx }) => {
        const { orphaned, shared } = await partitionChildren(
            ctx.db,
            ctx.session.user.id,
        );
        const credits = await creditSummary(ctx.db, ctx.session.user.id);
        return {
            childrenDeleted: orphaned.length,
            childrenHandedOver: shared.size,
            /**
             * What this Account Holder can spend (SM9, SM13): the balance,
             * how many Credits expire soonest and when, whether a monthly
             * plan is running, and every grant, spend, refund and expiry,
             * newest first, each in the Guardian's terms.
             */
            credits: {
                ...credits,
                history: await labelHistory(ctx.db, credits.history),
            },
        };
    }),

    /**
     * Whether a checkout's Credits have landed (SM13): what the page the
     * provider returns to asks until they have. The grant arrives by the
     * provider's event, which can trail the Guardian back by a moment.
     */
    purchase: protectedProcedure
        .input(z.object({ checkoutId: z.string().min(1) }))
        .query(async ({ ctx, input }) => {
            const holderId = ctx.session.user.id;
            const granted = await purchaseGrantFor(
                ctx.db,
                holderId,
                input.checkoutId,
            );
            const { balance } = await creditSummary(ctx.db, holderId);
            return {
                landed: granted !== null,
                credits: granted?.credits ?? null,
                balance,
            };
        }),

    /**
     * Close the account and take the data with it.
     *
     * A Child is the root of the data, not the Guardian, and Guardianship can
     * be shared (ADR 0001). So "delete my account" cannot simply cascade:
     *
     *   - A Child this Guardian is the **only** Guardian of has nobody left
     *     to look after it, so it is purged exactly as `child.delete` purges
     *     one — stored objects first, then the row, whose cascades take the
     *     Profile Versions, Stories, Books and Editions with it.
     *   - A Child with another Guardian **survives**. Only this Guardian's
     *     Guardianship row goes, and the other Guardian keeps the Child, the
     *     shelf and every book on it. Deleting one person's account must not
     *     delete another person's child.
     *
     * Then the `user` row, whose own cascades remove the sessions, the OAuth
     * accounts, the Credit ledger and any Guardianship rows not already
     * gone.
     *
     * Polar first: this bypasses Better Auth, so the Polar plugin's delete
     * hook never runs. A leftover customer blocks the email from signing up
     * again. Orders and receipts stay at Polar.
     */
    delete: protectedProcedure.mutation(async ({ ctx }) => {
        const userId = ctx.session.user.id;
        await ctx.payments.forgetAccountHolder(userId);

        const { orphaned, shared } = await partitionChildren(ctx.db, userId);

        // Storage before rows, for the same reason `child.delete` does it:
        // a failure half way must never leave objects behind with no row
        // pointing at them to re-delete them from.
        for (const childId of orphaned) {
            await purgeChildStorage(ctx.storage, childId);
        }

        if (orphaned.length > 0) {
            await ctx.db.delete(child).where(inArray(child.id, orphaned));
        }

        await ctx.db.delete(user).where(eq(user.id, userId));

        return {
            deleted: true as const,
            childrenDeleted: orphaned.length,
            childrenHandedOver: shared.size,
        };
    }),
});
