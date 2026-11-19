import { protectedProcedure, publicProcedure, router } from "../index";
import { childRouter } from "./child";
import { platformRouter } from "./platform";
import { scenarioRouter } from "./scenario";
import { storyRouter } from "./story";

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
    child: childRouter,
    story: storyRouter,
});
export type AppRouter = typeof appRouter;
