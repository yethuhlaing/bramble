import { serve } from "inngest/next";

import { inngest, jobFunctions } from "../../../services";

/**
 * The job endpoint.
 *
 * Authenticated by Inngest's request signature. The signing key is set on the
 * client at construction, and `serveGuard` throws there when it is missing
 * outside local development: an unsigned job endpoint lets anyone run our
 * functions, at our expense, against our database.
 */
export const { GET, POST, PUT } = serve({
    client: inngest,
    functions: jobFunctions,
});
