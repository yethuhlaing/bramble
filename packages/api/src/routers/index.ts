import { protectedProcedure, publicProcedure, router } from "../index";
import { platformRouter } from "./platform";
import { scenarioRouter } from "./scenario";

export const appRouter = router({
    healthCheck: publicProcedure.query(() => {
        return "OK";
    }),
    privateData: protectedProcedure.query(({ ctx }) => {
        return {
            message: "This is private",
            user: ctx.session.user,
        };
    }),
    platform: platformRouter,
    scenario: scenarioRouter,
});
export type AppRouter = typeof appRouter;
