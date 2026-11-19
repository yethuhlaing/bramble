import type { Database } from "@cartoon/db";
import { generationEvent } from "@cartoon/db/schema/generation";

/**
 * Writes the one audit row every generation must leave behind (S15).
 *
 * Call it from the generation job bodies (S4 stories, S7 character sheets,
 * S8 editions) once per generation, success or failure, with the same
 * `requestId` the job event carried — that id is what links the audit row to
 * the background job and to every provider `ModelCallRecord` (F7).
 */

export type GenerationOutcome = "succeeded" | "failed" | "refused";

export type GenerationEventInput = {
    /** The F7 request identifier (`ctx.requestId` / the job payload's). */
    requestId: string;
    childId: string;
    /** What was generated: "story" | "character_sheet" | "edition" | … */
    kind: string;
    /** The Skeleton version generated from; omit where none applies. */
    skeletonVersionId?: string | null;
    inputs: unknown;
    /** Omit when the generation produced nothing. */
    outputs?: unknown;
    outcome: GenerationOutcome;
};

export async function recordGenerationEvent(
    db: Database,
    event: GenerationEventInput,
): Promise<{ id: string }> {
    const id = crypto.randomUUID();
    await db.insert(generationEvent).values({
        id,
        requestId: event.requestId,
        childId: event.childId,
        kind: event.kind,
        skeletonVersionId: event.skeletonVersionId ?? null,
        inputs: event.inputs,
        outputs: event.outputs ?? null,
        outcome: event.outcome,
    });
    return { id };
}
