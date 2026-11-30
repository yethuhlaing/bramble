import { defineRelationsPart } from "drizzle-orm";
import {
    index,
    pgTable,
    text,
    timestamp,
    uniqueIndex,
} from "drizzle-orm/pg-core";

import { child, profileVersion } from "./child";

/**
 * The Character Sheet: the trait-derived reference image every Page of every
 * Book is drawn from (ADR 0005: no photographic anchor exists anywhere).
 *
 * Keyed by the Profile Version it derives from, not by the Child alone: a
 * Profile edit mints a NEW sheet for the new version while the old row — and
 * the Books rendered from it — stay untouched (ADR 0002). "The Child's
 * current sheet" is the row for `child.current_profile_version_id`.
 */
export const characterSheet = pgTable(
    "character_sheet",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        childId: text("child_id")
            .notNull()
            .references(() => child.id, { onDelete: "cascade" }),
        profileVersionId: text("profile_version_id")
            .notNull()
            .references(() => profileVersion.id, { onDelete: "cascade" }),
        /** Content-addressed `@bramble/storage` key of the reference image. */
        imageKey: text("image_key").notNull(),
        /**
         * Which House Style LoRA minted this sheet. Nullable, and null for
         * every sheet minted since the LoRA was removed: the House Style is
         * carried by the prompt and by this sheet itself, so there is no
         * adapter left to record. Kept for the rows that predate that.
         */
        styleLoraId: text("style_lora_id"),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [
        // Generated once per Profile Version; regeneration is a no-op.
        uniqueIndex("character_sheet_profileVersionId_idx").on(
            table.profileVersionId,
        ),
        index("character_sheet_childId_idx").on(table.childId),
    ],
);

export const characterSheetRelations = defineRelationsPart(
    { characterSheet, child, profileVersion },
    (r) => ({
        characterSheet: {
            child: r.one.child({
                from: r.characterSheet.childId,
                to: r.child.id,
            }),
            profileVersion: r.one.profileVersion({
                from: r.characterSheet.profileVersionId,
                to: r.profileVersion.id,
            }),
        },
    }),
);
