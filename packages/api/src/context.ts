import type { Session } from "@cartoon/auth";
import type { Database } from "@cartoon/db";

export type Context = {
  session: Session | null;
  db: Database;
};
