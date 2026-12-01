import type { Database } from "@bramble/db";
import { guardianship } from "@bramble/db/schema/child";
import { userPreferences } from "@bramble/db/schema/preferences";
import type { Sensitivities } from "@bramble/story";
import { eq } from "drizzle-orm";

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
    /*
     * One round trip, and an inner join rather than two reads.
     *
     * This sits on the path every Story generation and every safety gate
     * takes, often several times in one run, so the cost of asking is paid
     * far more often than the answer is non-empty: most Guardians have never
     * opened Settings and so have no `user_preferences` row at all. The inner
     * join makes that case return zero rows, which is both the cheapest
     * possible answer and the correct one.
     */
    const rows = await db
        .select({
            topics: userPreferences.alwaysAvoidTopics,
            words: userPreferences.alwaysAvoidWords,
        })
        .from(guardianship)
        .innerJoin(
            userPreferences,
            eq(userPreferences.userId, guardianship.guardianId),
        )
        .where(eq(guardianship.childId, childId));

    if (rows.length === 0) return own;

    const topics = rows.flatMap((row) => row.topics);
    const words = rows.flatMap((row) => row.words);

    // A row exists but both lists are empty — a Guardian who saved the page
    // without typing anything. Nothing to widen, and no new array to make.
    if (topics.length === 0 && words.length === 0) return own;

    return {
        topicsToAvoid: union(own.topicsToAvoid, topics),
        wordsToAvoid: union(own.wordsToAvoid, words),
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
