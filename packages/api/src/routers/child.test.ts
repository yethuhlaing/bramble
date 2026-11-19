import { child, guardianship, profileVersion } from "@cartoon/db/schema/child";
import { eq, getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { createAuthedHarness } from "../testing/fixtures";

/**
 * S1 — Child, Guardianship and Profile Version.
 *
 * The seam is the tRPC caller (F6 harness). One test per acceptance
 * criterion. The builder UI is W4's; this suite covers the router only.
 */

/** A complete Profile as a Guardian would enter it. */
const minaProfile = {
    ageBand: "6-8" as const,
    readingLevel: "early_reader" as const,
    familyStructure: "two_mums" as const,
    name: "Mina",
    namePronunciation: "MEE-nah",
    pronouns: "she/her",
    appearance: {
        skinTone: "medium-deep",
        hairColour: "black",
        hairTexture: "curly",
        hairLength: "short",
        eyeColour: "brown",
        glasses: true,
        freckles: false,
        wheelchair: true,
        hearingAid: false,
        prosthetic: false,
        birthmark: false,
        feedingTube: false,
    },
    worldDetails: {
        siblings: [{ name: "Leo", age: 4 }],
        pets: [{ name: "Biscuit", species: "dog" }],
        comfortObject: "a frayed blue blanket",
        favouriteColour: "purple",
    },
    sensitivities: {
        topicsToAvoid: ["hospitals"],
        wordsToAvoid: ["naughty"],
        knownTriggers: ["loud noises"],
    },
};

describe("child router", () => {
    it("round-trips a Profile: create then get returns every declared trait", async () => {
        const guardian = await createAuthedHarness();

        const created = await guardian.caller.child.create(minaProfile);
        const fetched = await guardian.caller.child.get({
            childId: created.id,
        });

        // The avatar preview and the builder render from exactly this read.
        expect(fetched).toMatchObject(minaProfile);
        expect(fetched.id).toBe(created.id);
        expect(fetched.profileVersionId).toBe(created.profileVersionId);
    });

    it("creates exactly one Guardianship for the creating adult, and child has no owner column", async () => {
        const guardian = await createAuthedHarness();

        const created = await guardian.caller.child.create(minaProfile);

        const links = await guardian.db
            .select()
            .from(guardianship)
            .where(eq(guardianship.childId, created.id));
        expect(links).toHaveLength(1);
        expect(links[0]?.guardianId).toBe(guardian.userId);

        // ADR 0001: access hangs off the Guardianship link, never the child row.
        const childColumns = Object.keys(getTableColumns(child));
        expect(childColumns).toEqual(
            expect.not.arrayContaining(["ownerId", "userId", "accountId"]),
        );
    });

    it("writes a new Profile Version on edit and leaves the old one pinned in place", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(minaProfile);

        // A Story generated now would pin this version id (ADR 0002).
        const pinnedVersionId = created.profileVersionId;

        const updated = await guardian.caller.child.update({
            childId: created.id,
            name: "Minerva",
        });

        expect(updated.profileVersionId).not.toBe(pinnedVersionId);
        expect(updated.name).toBe("Minerva");

        // The pinned version is untouched: same row, same traits.
        const pinned = await guardian.db
            .select()
            .from(profileVersion)
            .where(eq(profileVersion.id, pinnedVersionId));
        expect(pinned).toHaveLength(1);
        expect(pinned[0]?.name).toBe("Mina");
        expect(pinned[0]?.appearance).toEqual(minaProfile.appearance);
    });

    it("changes Age Band and Reading Level independently", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(minaProfile);

        const olderBand = await guardian.caller.child.update({
            childId: created.id,
            ageBand: "9-12",
        });
        expect(olderBand.ageBand).toBe("9-12");
        expect(olderBand.readingLevel).toBe(minaProfile.readingLevel);

        const strongerReader = await guardian.caller.child.update({
            childId: created.id,
            readingLevel: "independent_reader",
        });
        expect(strongerReader.readingLevel).toBe("independent_reader");
        expect(strongerReader.ageBand).toBe("9-12");
    });

    it("keeps a Child invisible to an adult with no Guardianship link: not-found, never forbidden", async () => {
        const guardian = await createAuthedHarness();
        const stranger = await createAuthedHarness({ name: "Stranger" });

        const created = await guardian.caller.child.create(minaProfile);
        const childId = created.id;

        await expect(
            stranger.caller.child.get({ childId }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(
            stranger.caller.child.update({ childId, name: "Taken" }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        await expect(
            stranger.caller.child.delete({ childId }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });

        const strangersView = await stranger.caller.child.list();
        expect(strangersView.map((entry) => entry.id)).not.toContain(childId);

        // The Guardian is unaffected.
        const stillThere = await guardian.caller.child.get({ childId });
        expect(stillThere.name).toBe("Mina");
    });

    it("lists every Child of the caller, for the switcher", async () => {
        const guardian = await createAuthedHarness();

        const first = await guardian.caller.child.create(minaProfile);
        const second = await guardian.caller.child.create({
            ...minaProfile,
            name: "Leo",
            pronouns: "he/him",
            familyStructure: "grandparent_raised",
        });

        const listed = await guardian.caller.child.list();
        expect(listed.map((entry) => entry.id)).toEqual([first.id, second.id]);
        expect(listed.map((entry) => entry.name)).toEqual(["Mina", "Leo"]);
    });

    it("rejects any image field: likeness comes from declared traits only (ADR 0005)", async () => {
        const guardian = await createAuthedHarness();

        await expect(
            guardian.caller.child.create({
                ...minaProfile,
                appearance: {
                    ...minaProfile.appearance,
                    photoUrl: "https://example.invalid/mina.jpg",
                } as never,
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });

        // No row was written on the rejected create.
        const listed = await guardian.caller.child.list();
        expect(listed).toHaveLength(0);
    });
});
