import { protectedProcedure, publicProcedure, router } from "../index";
import { childRouter } from "./child";
import { platformRouter } from "./platform";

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
    child: childRouter,
});
export type AppRouter = typeof appRouter;
