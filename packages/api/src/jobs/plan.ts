import type { Database } from "@bramble/db";
import { skeletonVersion, story } from "@bramble/db/schema/story";
import {
    arcSteers,
    buildPagePlan,
    parseSkeleton,
    resolveStorySettings,
    skeletonFromArc,
    steersFrom,
    takeawayOf,
    type EngineProfile,
    type PagePlan,
} from "@bramble/story";
import { eq } from "drizzle-orm";

export type StoryRow = typeof story.$inferSelect;

/**
 * The page plan a Story was generated from, rebuilt.
 *
 * A composed Story (ADR 0009) has no Skeleton version: its Arc was frozen
 * in the Blueprint at `start`, so that is what the plan comes from, and
 * `skeletonFromArc` turns it back into the Skeleton the engine plans. A
 * Story made before ADR 0009 still has its authored Skeleton. Either way the
 * result is the plan the job built, which is the only thing that makes a
 * regenerated Page a new attempt at the same page.
 *
 * Shared by the router (a single-page regeneration) and the editing job
 * (ADR 0012), which amends the Blueprint's arc and then plans from it.
 */
export class NoPlanError extends Error {
    constructor() {
        super("This Story has no confirmed plan to regenerate from");
        this.name = "NoPlanError";
    }
}

export async function rebuildPagePlan(
    db: Database,
    storyRow: StoryRow,
    engineProfile: EngineProfile,
): Promise<PagePlan> {
    const arc = storyRow.blueprint?.arc ?? [];
    if (storyRow.skeletonVersionId === null) {
        if (arc.length === 0) {
            throw new NoPlanError();
        }
        return buildPagePlan(
            skeletonFromArc(
                arc.map((step) => ({
                    id: step.beatId,
                    label: step.label,
                    line: step.line,
                })),
                storyRow.blueprint?.kind === "full" ? "full" : "short",
            ),
            engineProfile,
            {},
            {
                steers: arcSteers(arc),
                settings: resolveStorySettings(
                    storyRow.blueprint?.settings ?? storyRow.brief?.settings,
                    storyRow.createdAt,
                ),
                // The last Page is rewritten with the Takeaway again; any
                // other Page never sees it (SM4).
                takeaway: takeawayOf(storyRow.blueprint?.storyline),
                context: {
                    title:
                        storyRow.blueprint?.title ??
                        `A story for ${engineProfile.name}`,
                    summary:
                        storyRow.blueprint?.summary ??
                        storyRow.brief?.summary ??
                        storyRow.situationText ??
                        "",
                    cast: storyRow.blueprint?.cast ?? [],
                    arc: arc.map((step) => ({
                        label: step.label,
                        line: step.line,
                    })),
                },
            },
        );
    }

    const [version] = await db
        .select()
        .from(skeletonVersion)
        .where(eq(skeletonVersion.id, storyRow.skeletonVersionId))
        .limit(1);
    if (!version) {
        throw new Error("The Story's Skeleton version is missing");
    }
    return buildPagePlan(
        parseSkeleton(version.content),
        engineProfile,
        storyRow.intakeAnswers,
        { steers: steersFrom(arc) },
    );
}
