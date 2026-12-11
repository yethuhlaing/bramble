import { tenantPrefix, type Storage } from "@bramble/storage";

/**
 * Every entity type that stores objects under a Child tenant (F2 key layout:
 * `<entityType>/<childId>/...`). This is THE list the per-Child purge walks,
 * in both buckets.
 *
 * Any ticket that calls `storage.put` with a new `entityType` MUST add it
 * here, or that ticket's objects survive a purge. There is no other copy of
 * this list.
 */
export const CHILD_STORAGE_ENTITY_TYPES = [
    "child",
    "character_sheet",
    "story",
    "book",
    "edition",
    // A Film's frames, Narration, clips and mp4 (ADR 0013, FM5/FM6).
    "film",
] as const;

const BUCKETS = ["public", "private"] as const;

/**
 * Removes every stored object belonging to one Child: one prefix delete per
 * entity type per bucket — exactly what the tenant-scoped key layout was
 * designed for (ADR 0001: deletion is per Child).
 *
 * Database rows are not handled here; deleting the `child` row cascades
 * through every table that hangs off it.
 */
export async function purgeChildStorage(
    storage: Storage,
    childId: string,
): Promise<number> {
    let removed = 0;
    for (const bucket of BUCKETS) {
        for (const entityType of CHILD_STORAGE_ENTITY_TYPES) {
            removed += await storage.deleteByPrefix(
                bucket,
                tenantPrefix(entityType, childId),
            );
        }
    }
    return removed;
}
