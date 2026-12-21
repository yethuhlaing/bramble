import type { AppRouter } from "@bramble/api/routers/index";
import type { inferProcedureOutput } from "@trpc/server";

/**
 * Where one Voice's Read-Along of a Book stands (SM8): made, being made,
 * failed, or not asked for. The router's own output, so a change to it
 * breaks the Book's page at compile time.
 */
export type ReadAlongView = inferProcedureOutput<
    AppRouter["readAlong"]["forBook"]
>["readAlongs"][number];
