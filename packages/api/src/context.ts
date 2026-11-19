import type { Ai } from "@cartoon/ai";
import type { Payments, Session } from "@cartoon/auth";
import type { Cache } from "@cartoon/cache";
import type { Database } from "@cartoon/db";
import type { Jobs } from "@cartoon/jobs";
import type { Storage } from "@cartoon/storage";

/**
 * The dependency contract for the entire API surface, and the seam the whole
 * test suite binds to.
 *
 * Every field is an **interface**, never a concrete client. Each platform
 * package exports its interface alongside its factory, and the factory's
 * return type satisfies it — which is what lets the harness build this object
 * from fakes alone.
 *
 * A procedure that imports a service module directly is a defect. See the
 * package README.
 */
export type Context = {
    session: Session | null;
    db: Database;
    jobs: Jobs;
    ai: Ai;
    storage: Storage;
    cache: Cache;
    /**
     * Reads payment state from Polar (S12). Polar is the only source of
     * truth for who has paid; nothing in our database duplicates it.
     */
    payments: Payments;
    /**
     * Generated at the context boundary, once per request. Carried onto job
     * event payloads and model call records, so one identifier links a user
     * action to its background work and its provider calls.
     */
    requestId: string;
};
