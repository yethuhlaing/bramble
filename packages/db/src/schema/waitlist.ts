import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * W2 — the pre-launch Waitlist: adults who left an email on the landing page.
 *
 * A Waitlist entry is not an account and is linked to no Child (GLOSSARY), so
 * this table has no foreign keys and no relations. The unique email is what
 * makes a repeat submission a no-op rather than a duplicate row. There is no
 * admin screen; the table is read with SQL when needed.
 */
export const waitlist = pgTable("waitlist", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    email: text("email").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});
