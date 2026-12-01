import { appRouter } from "@bramble/api/routers/index";

import { requestIdFrom } from "../../../context";
import {
    ai,
    cache,
    db,
    email,
    jobs,
    payments,
    storage,
} from "../../../services";

/**
 * Per-dependency health.
 *
 * Reports database, cache and storage **independently**, so a vendor outage
 * is distinguishable from ours without reading logs. One boolean would turn
 * "R2 is down" into "something is down", and the next step would be reading
 * logs — which is the thing this endpoint exists to avoid.
 *
 * It runs through the router rather than probing the clients here, so the
 * endpoint and its test exercise the same code.
 */
export async function GET(request: Request): Promise<Response> {
    const requestId = requestIdFrom(request.headers);

    const caller = appRouter.createCaller({
        session: null,
        db,
        jobs,
        ai,
        storage,
        cache,
        email,
        payments,
        requestId,
    });

    const health = await caller.platform.health();

    return Response.json(health, {
        status: health.ok ? 200 : 503,
        headers: {
            "cache-control": "no-store",
            "x-request-id": requestId,
        },
    });
}
