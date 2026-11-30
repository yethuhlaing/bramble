import type { Database } from "@bramble/db";
import { guardianship } from "@bramble/db/schema/child";
import { userPreferences } from "@bramble/db/schema/preferences";
import type { Sensitivities } from "@bramble/story";
import { eq, inArray } from "drizzle-orm";

/**
 * The household's standing avoid lists, folded into a Child's own (ADR 0011).
 *
 * This is the single point in the generation path that reads account-level
 * preferences, and it is deliberately the narrowest thing it could be: it
 * takes a Child's Sensitivities and returns Sensitivities with *more* in
 * them. It cannot remove a term, and it cannot touch any other generation
 * parameter, so a Story generated from a Profile Version stays reproducible
 * from that Version in the only direction that matters — nothing a Guardian
 * types here can loosen a constraint that a previous Story was held to.
 *
 * "Whose household?" is answered by the Child, not by the caller's session:
 * the preferences of every Guardian of that Child, unioned. That definition
 * is the one that still works in a background job, where there is no session
 * at all, and it is the one that stays right when Guardianship is shared —
 * two Guardians' avoid lists both apply, because either of them objecting is
 * reason enough to leave a topic out of a child's book.
 *
 * `knownTriggers` is untouched. A trigger is an observation about one child,
 * never a household policy, so there is nothing at account level to union in.
 */
export async function widenSensitivities(
    db: Database,
    childId: string,
    own: Sensitivities,
): Promise<Sensitivities> {
    const guardians = await db
        .select({ guardianId: guardianship.guardianId })
        .from(guardianship)
        .where(eq(guardianship.childId, childId));

    if (guardians.length === 0) return own;

    const rows = await db
        .select({
            topics: userPreferences.alwaysAvoidTopics,
            words: userPreferences.alwaysAvoidWords,
        })
        .from(userPreferences)
        .where(
            inArray(
                userPreferences.userId,
                guardians.map((g) => g.guardianId),
            ),
        );

    if (rows.length === 0) return own;

    return {
        topicsToAvoid: union(own.topicsToAvoid, rows.flatMap((r) => r.topics)),
        wordsToAvoid: union(own.wordsToAvoid, rows.flatMap((r) => r.words)),
        knownTriggers: own.knownTriggers,
    };
}

/**
 * Case-insensitive union that keeps the Child's own spelling where the two
 * lists collide — the gates lowercase before matching anyway, and a Profile's
 * own wording is the one a Guardian will recognise if it ever surfaces in an
 * audit line.
 */
function union(own: string[], household: string[]): string[] {
    const seen = new Set(own.map((term) => term.trim().toLowerCase()));
    const merged = [...own];

    for (const term of household) {
        const normalised = term.trim().toLowerCase();
        if (!normalised || seen.has(normalised)) continue;
        seen.add(normalised);
        merged.push(term.trim());
    }

    return merged;
}
