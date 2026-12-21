import type { Ai } from "@bramble/ai";
import type { Payments, Session } from "@bramble/auth";
import type { Cache } from "@bramble/cache";
import type { Database } from "@bramble/db";
import type { Email } from "@bramble/email";
import type { Jobs } from "@bramble/jobs";
import type { Storage } from "@bramble/storage";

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
     * Outbound mail (W8). Optional in effect rather than in type: with no
     * provider configured every send is a recorded no-op, so a procedure
     * never has to ask whether mail is on before offering to send some.
     */
    email: Email;
    /**
     * The payment provider (SM11): verifies its events, which the payment
     * entry point turns into Credit ledger writes, and forgets a customer
     * on account deletion. Never asked who has paid: the ledger says
     * (SM12).
     */
    payments: Payments;
    /**
     * Generated at the context boundary, once per request. Carried onto job
     * event payloads and model call records, so one identifier links a user
     * action to its background work and its provider calls.
     */
    requestId: string;
};
