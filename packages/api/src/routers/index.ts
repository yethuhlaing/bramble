import { protectedProcedure, publicProcedure, router } from "../index";
import { characterSheetRouter } from "./character-sheet";
import { childRouter } from "./child";
import { editionRouter } from "./edition";
import { libraryRouter } from "./library";
import { platformRouter } from "./platform";
import { scenarioRouter } from "./scenario";
import { storyRouter } from "./story";
import { waitlistRouter } from "./waitlist";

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
    characterSheet: characterSheetRouter,
    edition: editionRouter,
    library: libraryRouter,
    waitlist: waitlistRouter,
});
export type AppRouter = typeof appRouter;
