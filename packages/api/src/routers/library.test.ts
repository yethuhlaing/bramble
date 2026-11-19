import { book, type BookContent } from "@cartoon/db/schema/book";
import { guardianship } from "@cartoon/db/schema/child";
import { scenario, skeletonVersion, story } from "@cartoon/db/schema/story";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * S13 — the Child Library: every Book for a Child, chronological, scoped by
 * Guardianship (ADR 0001), with re-reads counted per Book.
 *
 * Books are inserted directly as fixtures (one Book per finalised Story is
 * S10's job and tested there); assertions go through the library caller.
 */

const PROFILE = {
    name: "Ayla",
    ageBand: "5-7",
    readingLevel: "early_reader",
    pronouns: "she/her",
    familyStructure: "single_parent",
    appearance: {
        skinTone: "light brown",
        hairColour: "black",
        hairTexture: "curly",
        hairLength: "short",
        eyeColour: "brown",
        glasses: false,
        freckles: false,
        wheelchair: false,
        hearingAid: false,
        prosthetic: false,
        birthmark: false,
        feedingTube: false,
    },
    worldDetails: {},
} as const;

describe("library", () => {
    let h: AuthedHarness;
    let scenarioId: string;
    let skeletonVersionId: string;

    beforeAll(async () => {
        h = await createAuthedHarness();
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);

        scenarioId = crypto.randomUUID();
        await h.db.insert(scenario).values({
            id: scenarioId,
            slug: `library-fixture-${scenarioId}`,
            category: "life_change",
            title: "A new school",
            blurb: "Starting somewhere new",
            ageBands: ["2-4", "5-7", "8-10"],
        });
        skeletonVersionId = crypto.randomUUID();
        await h.db.insert(skeletonVersion).values({
            id: skeletonVersionId,
            scenarioId,
            kind: "short",
            version: 1,
            content: {},
            status: "live",
        });
    });

    afterEach(() => h.reset());

    async function createChild(name = "Ayla") {
        return h.caller.child.create({ ...PROFILE, name });
    }

    async function insertBook(
        childView: { id: string; profileVersionId: string },
        title: string,
        createdAt: Date,
        coverKey: string | null = `covers/${crypto.randomUUID()}`,
    ) {
        const storyId = crypto.randomUUID();
        await h.db.insert(story).values({
            id: storyId,
            childId: childView.id,
            scenarioId,
            skeletonVersionId,
            profileVersionId: childView.profileVersionId,
            status: "finalised",
            intakeAnswers: {},
        });
        const content: BookContent = {
            title,
            dedication: null,
            parentLetter: null,
            pages: [{ pageNumber: 1, text: "Once upon a time.", artKey: null }],
            coverKey,
            skeletonVersionId,
            profileVersionId: childView.profileVersionId,
        };
        const rows = await h.db
            .insert(book)
            .values({ childId: childView.id, storyId, content, createdAt })
            .returning();
        const row = rows[0];
        if (!row) throw new Error("fixture insert failed");
        return row;
    }

    it("is scoped by Guardianship, not by the account that paid: a stranger sees nothing, a granted co-Guardian sees the shelf", async () => {
        const childView = await createChild();
        const inserted = await insertBook(childView, "The Shelf", new Date());

        const stranger = await createAuthedHarness({ name: "Stranger" });
        await expect(
            stranger.caller.library.listForChild({ childId: childView.id }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });

        const coGuardian = await createAuthedHarness({ name: "CoGuardian" });
        await h.db.insert(guardianship).values({
            childId: childView.id,
            guardianId: coGuardian.userId,
        });
        const shelf = await coGuardian.caller.library.listForChild({
            childId: childView.id,
        });
        expect(shelf.map((b) => b.id)).toEqual([inserted.id]);
    });

    it("lists Books in chronological order with title, signed cover URL and re-read count", async () => {
        const childView = await createChild();
        const middle = await insertBook(
            childView,
            "Middle",
            new Date("2026-02-01T00:00:00Z"),
        );
        const first = await insertBook(
            childView,
            "First",
            new Date("2026-01-01T00:00:00Z"),
        );
        const last = await insertBook(
            childView,
            "Last",
            new Date("2026-03-01T00:00:00Z"),
            null,
        );

        const shelf = await h.caller.library.listForChild({
            childId: childView.id,
        });
        expect(shelf.map((b) => b.id)).toEqual([first.id, middle.id, last.id]);
        const [head, , tail] = shelf;
        expect(head).toMatchObject({
            id: first.id,
            title: "First",
            rereadCount: 0,
        });
        expect(head?.createdAt).toEqual(first.createdAt);
        expect(head?.coverUrl).toContain(first.content.coverKey);
        expect(tail?.coverUrl).toBeNull();
    });

    it("a Guardian with two Children sees the right shelf for the selected Child", async () => {
        const ayla = await createChild("Ayla");
        const noor = await createChild("Noor");
        await insertBook(ayla, "Ayla's Book", new Date());
        const noorsBook = await insertBook(noor, "Noor's Book", new Date());

        const shelf = await h.caller.library.listForChild({
            childId: noor.id,
        });
        expect(shelf.map((b) => b.id)).toEqual([noorsBook.id]);
    });

    it("re-reads are counted per Book", async () => {
        const childView = await createChild();
        const reread = await insertBook(childView, "Read Again", new Date());
        const untouched = await insertBook(childView, "Untouched", new Date());

        await h.caller.library.recordReread({
            childId: childView.id,
            bookId: reread.id,
        });
        const second = await h.caller.library.recordReread({
            childId: childView.id,
            bookId: reread.id,
        });
        expect(second.rereadCount).toBe(2);

        const shelf = await h.caller.library.listForChild({
            childId: childView.id,
        });
        const byId = new Map(shelf.map((b) => [b.id, b.rereadCount]));
        expect(byId.get(reread.id)).toBe(2);
        expect(byId.get(untouched.id)).toBe(0);
    });
});
