import { book } from "@bramble/db/schema/book";
import { storyConversation } from "@bramble/db/schema/conversation";
import { page, story } from "@bramble/db/schema/story";
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runEditStory } from "../jobs/editStory";
import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    pageTextOf,
    startComposedStory,
    STORY_ARC,
    stubSafeStory,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * ADR 0012: the Conversation continues after the Preview, and acts. One
 * test per promise, at the one seam: the tRPC caller, with the edit job
 * run inline so what a Guardian sees after "the change has landed" is what
 * is asserted on.
 */

/** The marker every editing prompt carries, for the fake to key on. */
const EDIT_KEY = "The pages as they stand:";

describe("editing a Story by talking, and Revisions (ADR 0012)", () => {
    let h: AuthedHarness;

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: {
                "story/generate": (payload, step) =>
                    runGenerateStory(
                        {
                            db: h.db,
                            ai: h.context.ai,
                            cache: h.context.cache,
                            storage: h.context.storage,
                        },
                        payload,
                        step,
                        2,
                    ),
                "story/edit": (payload, step) =>
                    runEditStory(
                        {
                            db: h.db,
                            ai: h.context.ai,
                            cache: h.context.cache,
                            storage: h.context.storage,
                        },
                        payload,
                        step,
                        2,
                    ),
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    async function readyStory() {
        const child = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: child.id });
        const started = await h.caller.story.start(
            startComposedStory(child.id),
        );
        stubSafeStory(h);
        await h.caller.story.generate({
            childId: child.id,
            storyId: started.id,
        });
        const after = await h.caller.story.get({
            childId: child.id,
            storyId: started.id,
        });
        expect(after.status).toBe("ready_for_review");
        return { childId: child.id, storyId: started.id, story: after };
    }

    async function pageRows(storyId: string) {
        return h.db
            .select()
            .from(page)
            .where(eq(page.storyId, storyId))
            .orderBy(asc(page.pageNumber));
    }

    it("a turn that only asks back changes nothing and is kept in the thread", async () => {
        const { childId, storyId } = await readyStory();
        const said = "Can you make it a bit different?";
        h.ai.stubText(said, ALLOW);
        h.ai.stubText(EDIT_KEY, {
            reply: "Of course — which page, and what feels off about it?",
            actions: [],
        });

        const result = await h.caller.story.edit({
            childId,
            storyId,
            text: said,
        });
        expect(result.outcome).toBe("answered");
        if (result.outcome !== "answered") return;
        expect(result.working).toBe(false);
        expect(result.actions).toEqual([]);

        const after = await h.caller.story.get({ childId, storyId });
        expect(after.status).toBe("ready_for_review");
        const thread = await h.caller.story.editThread({ childId, storyId });
        expect(thread.transcript.at(-2)).toEqual({
            role: "guardian",
            text: said,
        });
        expect(thread.transcript.at(-1)?.role).toBe("agent");
    });

    it("rewrites exactly the page the parent named, with their instruction, and draws it again", async () => {
        const { childId, storyId, story: before } = await readyStory();
        const said = "Page two is too scary, make it gentler.";
        h.ai.stubText(said, ALLOW);
        h.ai.stubText(EDIT_KEY, {
            reply: "I'll soften page two.",
            actions: [
                { kind: "rewrite_page", pageNumber: 2, instruction: "gentler" },
            ],
        });
        // The rewrite's prompt carries the instruction; key on it.
        h.ai.stubText("asked for this change", {
            narration: "Ayla thinks about school. It is okay.",
            sceneNote: "Ayla on her bed, calm, bottom third quiet.",
        });
        h.ai.stubText("Ayla thinks about school. It is okay.", ALLOW);

        const result = await h.caller.story.edit({
            childId,
            storyId,
            text: said,
        });
        expect(result.outcome).toBe("answered");
        if (result.outcome !== "answered") return;
        expect(result.working).toBe(true);

        const after = await h.caller.story.get({ childId, storyId });
        expect(after.status).toBe("ready_for_review");
        expect(after.pages).toHaveLength(STORY_ARC.beats.length);
        const second = after.pages.find((p) => p.pageNumber === 2)!;
        expect(second.text).toBe("Ayla thinks about school. It is okay.");
        expect(second.artKey).toBeTruthy();
        expect(second.artKey).not.toBe(
            before.pages.find((p) => p.pageNumber === 2)?.artKey,
        );
        // Every other page is exactly as it was: words and art.
        for (const p of after.pages.filter((p) => p.pageNumber !== 2)) {
            const was = before.pages.find(
                (q) => q.pageNumber === p.pageNumber,
            )!;
            expect(p.text).toBe(was.text);
            expect(p.artKey).toBe(was.artKey);
        }
        // The editing steps are their own, so a page retries alone.
        expect(h.jobs.steps.some((s) => /edit-\d+-page-2$/.test(s))).toBe(true);
        expect(
            h.jobs.steps.some((s) => /edit-\d+-illustration-2$/.test(s)),
        ).toBe(true);
    });

    it("inserts a page up to the kind's ceiling, renumbering the rest and amending the plan; past the ceiling it is refused", async () => {
        const { childId, storyId } = await readyStory();
        const said = "Add a bit where the dog comes too.";
        h.ai.stubText(said, ALLOW);
        h.ai.stubText(EDIT_KEY, {
            reply: "Adding the dog after page three.",
            actions: [
                {
                    kind: "insert_page",
                    afterPageNumber: 3,
                    label: "The dog",
                    line: "Ayla's dog pads in and sits by her feet.",
                },
            ],
        });

        // A Short Story is already at its ceiling of six (ADR 0004).
        const refusedTurn = await h.caller.story.edit({
            childId,
            storyId,
            text: said,
        });
        expect(refusedTurn.outcome).toBe("answered");
        if (refusedTurn.outcome !== "answered") return;
        expect(refusedTurn.working).toBe(false);
        expect(refusedTurn.actions).toEqual([]);
        expect(await pageRows(storyId)).toHaveLength(6);

        // Take one out first, then the same insert fits.
        const remove = "Take page five out.";
        h.ai.stubText(remove, ALLOW);
        h.ai.stubText(EDIT_KEY, {
            reply: "Taking page five out.",
            actions: [{ kind: "remove_page", pageNumber: 5 }],
        });
        const removed = await h.caller.story.edit({
            childId,
            storyId,
            text: remove,
        });
        expect(removed.outcome === "answered" && removed.working).toBe(true);
        const afterRemove = await pageRows(storyId);
        expect(afterRemove.map((r) => r.pageNumber)).toEqual([1, 2, 3, 4, 5]);
        expect(afterRemove[4]?.text).toBe(pageTextOf("close"));

        h.ai.stubText(said, ALLOW);
        h.ai.stubText(EDIT_KEY, {
            reply: "Adding the dog after page three.",
            actions: [
                {
                    kind: "insert_page",
                    afterPageNumber: 3,
                    label: "The dog",
                    line: "Ayla's dog pads in and sits by her feet.",
                },
            ],
        });
        h.ai.stubText("This is page 4 of 6", {
            narration: "The dog sits by Ayla. She smiles.",
            sceneNote: "Ayla and her dog on the floor, bottom third quiet.",
        });
        h.ai.stubText("The dog sits by Ayla. She smiles.", ALLOW);
        const inserted = await h.caller.story.edit({
            childId,
            storyId,
            text: said,
        });
        expect(inserted.outcome === "answered" && inserted.working).toBe(true);

        const rows = await pageRows(storyId);
        expect(rows.map((r) => r.pageNumber)).toEqual([1, 2, 3, 4, 5, 6]);
        expect(rows[3]?.text).toBe("The dog sits by Ayla. She smiles.");
        expect(rows[3]?.artKey).toBeTruthy();
        expect(rows[4]?.text).toBe(pageTextOf("try"));

        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId));
        expect(row?.status).toBe("ready_for_review");
        expect(row?.blueprint?.arc.map((a) => a.label)[3]).toBe("The dog");
        expect(row?.blueprint?.arc).toHaveLength(6);
    });

    it("a Setting change redraws every picture (and the mood rewrites every page), recorded on the Blueprint", async () => {
        const { childId, storyId, story: before } = await readyStory();
        const said = "Yes, make it night time.";
        h.ai.stubText(said, ALLOW);
        h.ai.stubText(EDIT_KEY, {
            reply: "Switching every picture to night.",
            actions: [{ kind: "set_settings", settings: { light: "night" } }],
        });

        const result = await h.caller.story.edit({
            childId,
            storyId,
            text: said,
        });
        expect(result.outcome === "answered" && result.working).toBe(true);

        const after = await h.caller.story.get({ childId, storyId });
        expect(after.blueprint?.settings?.light).toBe("night");
        for (const p of after.pages) {
            const was = before.pages.find(
                (q) => q.pageNumber === p.pageNumber,
            )!;
            expect(p.text).toBe(was.text);
            expect(p.artKey).not.toBe(was.artKey);
        }
        expect(after.coverKey).not.toBe(before.coverKey);
        const nightCalls = h.ai.imageCalls.filter((c) =>
            c.prompt.includes("It is night"),
        );
        expect(nightCalls.length).toBeGreaterThanOrEqual(
            STORY_ARC.beats.length + 1,
        );
    });

    it("a Revision is a new Story cloned from the Book, with its thread; the Book is untouched (ADR 0002)", async () => {
        const { childId, storyId } = await readyStory();
        const frozen = await h.caller.story.finalise({ childId, storyId });

        const revision = await h.caller.story.revise({
            childId,
            bookId: frozen.id,
        });
        expect(revision.id).not.toBe(storyId);
        expect(revision.status).toBe("ready_for_review");
        expect(revision.profileVersionId).toBe(frozen.content.profileVersionId);
        expect(revision.title).toBe(frozen.content.title);

        const cloned = await h.caller.story.get({
            childId,
            storyId: revision.id,
        });
        expect(
            cloned.pages.map((p) => [p.pageNumber, p.text, p.artKey]),
        ).toEqual(
            frozen.content.pages.map((p) => [p.pageNumber, p.text, p.artKey]),
        );

        const [thread] = await h.db
            .select()
            .from(storyConversation)
            .where(eq(storyConversation.storyId, revision.id));
        expect(thread?.status).toBe("started");

        // Editing the Revision never reaches the Book.
        const said = "Make page one happier.";
        h.ai.stubText(said, ALLOW);
        h.ai.stubText(EDIT_KEY, {
            reply: "Brightening page one.",
            actions: [
                { kind: "rewrite_page", pageNumber: 1, instruction: "happier" },
            ],
        });
        h.ai.stubText("asked for this change", {
            narration: "Ayla wakes up happy.",
            sceneNote: "Ayla stretching in bed, smiling, bottom third quiet.",
        });
        h.ai.stubText("Ayla wakes up happy.", ALLOW);
        await h.caller.story.edit({
            childId,
            storyId: revision.id,
            text: said,
        });

        const [bookAfter] = await h.db
            .select()
            .from(book)
            .where(eq(book.id, frozen.id));
        expect(bookAfter?.content).toEqual(frozen.content);
        const edited = await h.caller.story.get({
            childId,
            storyId: revision.id,
        });
        expect(edited.pages[0]?.text).toBe("Ayla wakes up happy.");

        // Finalising the Revision is a second Book on the shelf.
        const second = await h.caller.story.finalise({
            childId,
            storyId: revision.id,
        });
        const shelf = await h.caller.library.listForChild({ childId });
        expect(shelf.map((b) => b.id)).toEqual(
            expect.arrayContaining([frozen.id, second.id]),
        );
    });

    it("a finalised Story cannot be edited by talking either", async () => {
        const { childId, storyId } = await readyStory();
        await h.caller.story.finalise({ childId, storyId });
        await expect(
            h.caller.story.edit({ childId, storyId, text: "Change page one." }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
    });
});
