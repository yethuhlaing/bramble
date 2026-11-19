import { createProgressHub } from "./progress-hub";
import { cache } from "./services";

/**
 * One hub per server instance, shared by every SSE connection it serves.
 *
 * This lives beside the composition point rather than inside it because it is
 * stateful: constructing a second one would double the cache reads it exists
 * to avoid.
 */
export const progressHub = createProgressHub(cache);
