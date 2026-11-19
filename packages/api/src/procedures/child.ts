import { child, guardianship } from "@cartoon/db/schema/child";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure } from "../index";

/**
 * The ONE place Child access is authorised (ADR 0001).
 *
 * A Child has no owner column: access is a Guardianship lookup from the
 * signed-in Account Holder to the Child. Every procedure that takes a
 * `childId` builds on this middleware; none re-checks access itself.
 * Later tickets (Character Sheet, Stories, deletion) reuse it unchanged.
 *
 * A caller with no Guardianship link gets NOT_FOUND, never FORBIDDEN:
 * a forbidden reply confirms the Child exists, which is itself a leak.
 */
export const childProcedure = protectedProcedure
    .input(z.object({ childId: z.string().min(1) }))
    .use(async ({ ctx, input, next }) => {
        const rows = await ctx.db
            .select({ child })
            .from(child)
            .innerJoin(
                guardianship,
                and(
                    eq(guardianship.childId, child.id),
                    eq(guardianship.guardianId, ctx.session.user.id),
                ),
            )
            .where(eq(child.id, input.childId))
            .limit(1);

        const found = rows[0];
        if (!found) {
            throw new TRPCError({
                code: "NOT_FOUND",
                message: "Child not found",
            });
        }

        return next({
            ctx: { ...ctx, child: found.child },
        });
    });
