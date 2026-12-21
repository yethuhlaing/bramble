import { narrationVoice } from "@bramble/ai/voices";
import type { Database } from "@bramble/db";
import { book } from "@bramble/db/schema/book";
import { child, profileVersion } from "@bramble/db/schema/child";
import { story } from "@bramble/db/schema/story";
import { eq, inArray } from "drizzle-orm";

import { readAlongOfSubject } from "../read-along";
import { reasonLabel } from "./index";
import type { HistoryEntry } from "./ledger";

/**
 * The Credit history in the Guardian's terms (SM13): "Short Book for Mia",
 * "Read-Along of a Short Book for Mia, read by Sarah", "Pack of 100
 * Credits" — never an internal id.
 *
 * Names are read now, not frozen into the ledger: the ledger outlives what
 * it names, and a Child who has been deleted is not named in it. Their
 * lines fall back to what was bought.
 */

export type LabelledEntry = HistoryEntry & { label: string };

/** The current name of each Child the given Stories and Books belong to. */
async function childNames(
    db: Database,
    storyIds: string[],
    bookIds: string[],
): Promise<{ byStory: Map<string, string>; byBook: Map<string, string> }> {
    const named = profileVersion.name;
    const [stories, books] = await Promise.all([
        storyIds.length === 0
            ? []
            : db
                  .select({ id: story.id, name: named })
                  .from(story)
                  .innerJoin(child, eq(child.id, story.childId))
                  .innerJoin(
                      profileVersion,
                      eq(profileVersion.id, child.currentProfileVersionId),
                  )
                  .where(inArray(story.id, storyIds)),
        bookIds.length === 0
            ? []
            : db
                  .select({ id: book.id, name: named })
                  .from(book)
                  .innerJoin(child, eq(child.id, book.childId))
                  .innerJoin(
                      profileVersion,
                      eq(profileVersion.id, child.currentProfileVersionId),
                  )
                  .where(inArray(book.id, bookIds)),
    ]);
    return {
        byStory: new Map(stories.map((row) => [row.id, row.name])),
        byBook: new Map(books.map((row) => [row.id, row.name])),
    };
}

export async function labelHistory(
    db: Database,
    entries: readonly HistoryEntry[],
): Promise<LabelledEntry[]> {
    const charged = entries.filter(
        (entry) => entry.kind === "spent" || entry.kind === "refunded",
    );
    const readAlongs = new Map(
        charged.flatMap((entry) => {
            const of = entry.subjectId
                ? readAlongOfSubject(entry.subjectId)
                : null;
            return of ? [[entry.subjectId!, of] as const] : [];
        }),
    );
    const storyIds = charged
        .map((entry) => entry.subjectId)
        .filter((id): id is string => id !== null && !readAlongs.has(id));
    const names = await childNames(
        db,
        [...new Set(storyIds)],
        [...new Set([...readAlongs.values()].map((of) => of.bookId))],
    );

    return entries.map((entry) => {
        const what = reasonLabel(entry.reason);
        const charge = entry.kind === "spent" || entry.kind === "refunded";
        if (!charge || !entry.subjectId) return { ...entry, label: what };

        const readAlong = readAlongs.get(entry.subjectId);
        if (readAlong) {
            const name = names.byBook.get(readAlong.bookId);
            const reader = narrationVoice(readAlong.voice)?.name;
            return {
                ...entry,
                label: [
                    name ? `${what} for ${name}` : what,
                    reader ? `read by ${reader}` : null,
                ]
                    .filter(Boolean)
                    .join(", "),
            };
        }
        const name = names.byStory.get(entry.subjectId);
        return { ...entry, label: name ? `${what} for ${name}` : what };
    });
}
