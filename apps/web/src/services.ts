import { createAuth } from "@cartoon/auth";
import { createDb } from "@cartoon/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);
