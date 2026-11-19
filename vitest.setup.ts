import { config } from "dotenv";

/**
 * Loads `.env.test` before any test imports the harness.
 *
 * The test suite deliberately does not use Varlock's generated `ENV`: that
 * accessor belongs to the application, and the whole point of the harness is
 * that a context can be built without it.
 */
config({ path: ".env.test", quiet: true });
