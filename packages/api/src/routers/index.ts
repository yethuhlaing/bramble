import { protectedProcedure, publicProcedure, router } from "../index";
import { accountRouter } from "./account";
import { characterSheetRouter } from "./character-sheet";
import { childRouter } from "./child";
import { editionRouter } from "./edition";
import { filmRouter } from "./film";
import { libraryRouter } from "./library";
import { platformRouter } from "./platform";
import { preferencesRouter } from "./preferences";
import { readAlongRouter } from "./read-along";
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
    account: accountRouter,
    preferences: preferencesRouter,
    scenario: scenarioRouter,
    child: childRouter,
    story: storyRouter,
    film: filmRouter,
    characterSheet: characterSheetRouter,
    edition: editionRouter,
    readAlong: readAlongRouter,
    library: libraryRouter,
    waitlist: waitlistRouter,
});
export type AppRouter = typeof appRouter;
