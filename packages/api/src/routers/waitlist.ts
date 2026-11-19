import { waitlist } from "@bramble/db/schema/waitlist";
import { z } from "zod";

import { publicProcedure, router } from "../index";

/**
 * W2 — the pre-launch landing page's only write. Public by design: a Waitlist
 * entry is not an account (GLOSSARY), and the page it is submitted from has no
 * way to sign in.
 */
export const waitlistRouter = router({
    /**
     * Record an email. A parent who submits the same address twice gets the
     * same success as the first time — `onConflictDoNothing` keeps the one
     * row, so a repeat is a no-op, never an error leaking who is on the list.
     */
    join: publicProcedure
        .input(z.object({ email: z.string().trim().pipe(z.email().max(320)) }))
        .mutation(async ({ ctx, input }) => {
            await ctx.db
                .insert(waitlist)
                .values({ email: input.email.toLowerCase() })
                .onConflictDoNothing({ target: waitlist.email });

            return { joined: true as const };
        }),
});
