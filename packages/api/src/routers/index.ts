import { protectedProcedure, publicProcedure, router } from "../index";
import { characterSheetRouter } from "./character-sheet";
import { childRouter } from "./child";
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
    child: childRouter,
    characterSheet: characterSheetRouter,
});
export type AppRouter = typeof appRouter;
