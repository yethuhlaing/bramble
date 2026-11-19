import { cacheKey, rateLimitKey } from "@cartoon/cache";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { publicProcedure, router } from "../index";

/**
 * Platform self-test and health.
 *
 * `selfTest` is the trivial procedure the reference test drives. It exists to
 * prove the wiring: every service reaches a procedure through the context,
 * and each one is exercised once. It carries no product meaning and nothing
 * depends on it.
 */

const SelfTestOutput = z.object({
    headline: z.string(),
    mood: z.enum(["calm", "bright", "stormy"]),
});

/** Keeps the self-test from being a free way to spend money on models. */
const SELF_TEST_RATE_LIMIT = { limit: 5, windowSeconds: 60 };
const SELF_TEST_CACHE_TTL_SECONDS = 60;

export const platformRouter = router({
    /**
     * Reports each dependency separately. One unreachable vendor does not mask
     * the others: a single boolean would turn "R2 is down" into "something is
     * down", and the next step would be reading logs.
     */
    health: publicProcedure.query(async ({ ctx }) => {
        const [database, cache, storage] = await Promise.all([
            ctx.db
                .execute(sql`select 1`)
                .then(() => true)
                .catch(() => false),
            ctx.cache.ping(),
            ctx.storage.ping(),
        ]);

        return {
            requestId: ctx.requestId,
            ok: database && cache && storage,
            dependencies: { database, cache, storage },
        };
    }),

    selfTest: publicProcedure
        .input(
            z.object({
                subject: z.string().min(1).max(64),
                /**
                 * Idempotent publishing is the default. Switching it off is how the
                 * reference test reaches the fail-open path without tripping the
                 * idempotency claim, which deliberately does not fail open.
                 */
                idempotent: z.boolean().default(true),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const limit = await ctx.cache.rateLimit(
                rateLimitKey("platform.selfTest", ctx.requestId),
                SELF_TEST_RATE_LIMIT,
            );
            if (!limit.allowed) {
                throw new TRPCError({
                    code: "TOO_MANY_REQUESTS",
                    message: "Self-test rate limit exceeded",
                });
            }

            const { value: text } = await ctx.ai.text.generate(
                {
                    role: "text.bulk",
                    schema: SelfTestOutput,
                    prompt: `Describe ${input.subject} in one line.`,
                },
                { requestId: ctx.requestId },
            );

            const image = await ctx.ai.image.generate(
                {
                    role: "image.bulk",
                    prompt: `An illustration of ${input.subject}.`,
                    destination: {
                        entityType: "platform",
                        tenantId: "self-test",
                        entityId: ctx.requestId,
                        purpose: "probe",
                    },
                },
                { requestId: ctx.requestId },
            );

            await ctx.cache.set(
                cacheKey("platform", "self-test", ctx.requestId),
                text.headline,
                SELF_TEST_CACHE_TTL_SECONDS,
            );

            const published = await ctx.jobs.publish(
                "platform/progress.demo",
                { jobId: ctx.requestId, steps: 3 },
                {
                    requestId: ctx.requestId,
                    idempotencyKey: input.idempotent
                        ? ctx.requestId
                        : undefined,
                },
            );

            return {
                requestId: ctx.requestId,
                headline: text.headline,
                mood: text.mood,
                imageKey: image.key,
                imagePublicUrl: image.publicUrl,
                rateLimitDegraded: limit.degraded,
                rateLimitRemaining: limit.remaining,
                jobPublished: published.published,
            };
        }),
});
