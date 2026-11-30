import { characterSheet } from "@bramble/db/schema/character-sheet";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { createAuthedHarness } from "../testing/fixtures";

/**
 * S7 — Character Sheet from Profile traits, and the House Style lock.
 *
 * The seam is the tRPC caller (F6 harness). One test per acceptance
 * criterion. ADR 0005: likeness comes from declared traits only.
 */

/** A Profile where every first-class medical/mobility trait is present. */
const profile = {
    ageBand: "5-7" as const,
    readingLevel: "early_reader" as const,
    familyStructure: "single_parent" as const,
    name: "Ayo",
    pronouns: "he/him",
    appearance: {
        skinTone: "deep",
        hairColour: "black",
        hairTexture: "coily",
        hairLength: "short",
        eyeColour: "brown",
        glasses: false,
        freckles: false,
        wheelchair: true,
        hearingAid: true,
        prosthetic: true,
        birthmark: true,
        feedingTube: true,
    },
};

describe("characterSheet router", () => {
    it("generates one sheet per Child via image.reference and reuses it for every later fetch", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(profile);

        const sheet = await guardian.caller.characterSheet.generate({
            childId: created.id,
        });

        expect(sheet.childId).toBe(created.id);
        expect(sheet.profileVersionId).toBe(created.profileVersionId);
        expect(sheet.imageUrl).toMatch(/^https:\/\//);
        expect(guardian.ai.imageCalls).toHaveLength(1);
        expect(guardian.ai.imageCalls[0]?.role).toBe("image.reference");

        // Generating again mints nothing new: the sheet is made once.
        const again = await guardian.caller.characterSheet.generate({
            childId: created.id,
        });
        expect(again.id).toBe(sheet.id);
        expect(guardian.ai.imageCalls).toHaveLength(1);

        // Every future Book starts from exactly this fetch.
        const fetched = await guardian.caller.characterSheet.get({
            childId: created.id,
        });
        expect(fetched).toEqual(sheet);
    });

    it("represents mobility aids, hearing aids, prosthetics, birthmarks and feeding tubes in the prompt", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(profile);

        await guardian.caller.characterSheet.generate({
            childId: created.id,
        });

        const prompt = guardian.ai.imageCalls[0]?.prompt ?? "";
        for (const trait of [
            "wheelchair",
            "hearing aid",
            "prosthetic",
            "birthmark",
            "feeding tube",
        ]) {
            expect(prompt).toContain(trait);
        }
    });

    it("rejects any payload that smuggles an image in (ADR 0005: no upload path)", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(profile);

        for (const smuggled of [
            { photo: "data:image/png;base64,AAAA" },
            { imageUrl: "https://evil.invalid/kid.png" },
            { referenceImage: "https://evil.invalid/kid.png" },
        ]) {
            await expect(
                guardian.caller.characterSheet.generate({
                    childId: created.id,
                    ...smuggled,
                } as never),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        }
        expect(guardian.ai.imageCalls).toHaveLength(0);
    });

    it("carries the House Style in the prompt — there is no style picker and no LoRA", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(profile);

        await guardian.caller.characterSheet.generate({
            childId: created.id,
        });

        const call = guardian.ai.imageCalls[0];
        expect(call?.role).toBe("image.reference");
        expect(call).not.toHaveProperty("lora");
        expect(call?.prompt).toContain("children's picture book");
    });

    it("mints a new sheet after a Profile change without altering the old one (finalised Books keep theirs)", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(profile);

        const first = await guardian.caller.characterSheet.generate({
            childId: created.id,
        });

        // The Child grows: the Guardian edits the Profile (new Profile Version).
        await guardian.caller.child.update({
            childId: created.id,
            appearance: { ...profile.appearance, hairLength: "long" },
        });

        const second = await guardian.caller.characterSheet.generate({
            childId: created.id,
        });
        expect(second.id).not.toBe(first.id);
        expect(second.profileVersionId).not.toBe(first.profileVersionId);

        // The old row survives untouched: a Book keyed to it stays intact.
        const rows = await guardian.db
            .select()
            .from(characterSheet)
            .where(eq(characterSheet.childId, created.id));
        expect(rows).toHaveLength(2);
        const oldRow = rows.find((row) => row.id === first.id);
        expect(oldRow?.imageKey).toBe(first.imageKey);
        expect(oldRow?.profileVersionId).toBe(first.profileVersionId);

        // The current sheet — what the next Book uses — is the new one.
        const current = await guardian.caller.characterSheet.get({
            childId: created.id,
        });
        expect(current.id).toBe(second.id);
    });
});
