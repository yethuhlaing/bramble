import { book } from "@bramble/db/schema/book";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    seedConversation,
    seedStory,
    startComposedStory,
    STORY_PROFILE,
} from "../testing/story-fixture";

/**
 * FM1 (ADR 0013): a Story row says which Form it is becoming, a Book or a
 * Film, beside its kind. The Book flow is unchanged for a Book; a Film is
 * refused by every Book-flow procedure that would preview, edit, regenerate,
 * revise or finalise it, because a Film is made blind. One test per promise,
 * at the one seam: the tRPC caller.
 */

describe("Form on a Story and a Conversation (FM1)", () => {
    let h: AuthedHarness;

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness();
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    async function createChild() {
        const view = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    it("a Story started through the Book flow has Form book", async () => {
        const child = await createChild();
        const started = await h.caller.story.start(
            startComposedStory(child.id),
        );
        const read = await h.caller.story.get({
            childId: child.id,
            storyId: started.id,
        });
        expect(read.form).toBe("book");
    });

    it("story.get still returns a Film Story, with its Form", async () => {
        const child = await createChild();
        const storyId = await seedStory(h.db, child.id, { form: "film" });
        const read = await h.caller.story.get({ childId: child.id, storyId });
        expect(read.form).toBe("film");
    });

    it("a Film Story's Page text cannot be edited: a Film is made blind", async () => {
        const child = await createChild();
        const storyId = await seedStory(h.db, child.id, { form: "film" });
        await expect(
            h.caller.story.updatePageText({
                childId: child.id,
                storyId,
                pageNumber: 1,
                text: "Ayla looked out of the window.",
            }),
        ).rejects.toMatchObject({
            code: "PRECONDITION_FAILED",
            message: expect.stringContaining("Film"),
        });
    });

    /**
     * Every other door of the Book flow, each tried on a Film Story in the
     * stage it would otherwise accept. The reason a Guardian sees names the
     * Form, not the stage.
     */
    const REFUSED: Array<{
        name: string;
        status: "draft" | "ready_for_review";
        call: (childId: string, storyId: string) => Promise<unknown>;
    }> = [
        {
            name: "generate",
            status: "draft",
            call: (childId, storyId) =>
                h.caller.story.generate({ childId, storyId }),
        },
        {
            name: "updateTitleDedication",
            status: "ready_for_review",
            call: (childId, storyId) =>
                h.caller.story.updateTitleDedication({
                    childId,
                    storyId,
                    title: "A new title",
                }),
        },
        {
            name: "updateParentLetter",
            status: "ready_for_review",
            call: (childId, storyId) =>
                h.caller.story.updateParentLetter({
                    childId,
                    storyId,
                    parentLetter: {
                        whatItDoes: "It helps.",
                        howToUse: "Read it slowly, together.",
                        conversationPrompts: [
                            "What did Ayla feel?",
                            "What helped her?",
                            "What would you do?",
                        ],
                    },
                }),
        },
        {
            name: "updatePageTextPlacement",
            status: "ready_for_review",
            call: (childId, storyId) =>
                h.caller.story.updatePageTextPlacement({
                    childId,
                    storyId,
                    pageNumber: 1,
                    placement: "top",
                }),
        },
        {
            name: "regeneratePageText",
            status: "ready_for_review",
            call: (childId, storyId) =>
                h.caller.story.regeneratePageText({
                    childId,
                    storyId,
                    pageNumber: 1,
                }),
        },
        {
            name: "retryPageIllustration",
            status: "ready_for_review",
            call: (childId, storyId) =>
                h.caller.story.retryPageIllustration({
                    childId,
                    storyId,
                    pageNumber: 1,
                }),
        },
        {
            name: "edit",
            status: "ready_for_review",
            call: (childId, storyId) =>
                h.caller.story.edit({
                    childId,
                    storyId,
                    text: "Make the ending happier, please.",
                }),
        },
        {
            name: "editThread",
            status: "ready_for_review",
            call: (childId, storyId) =>
                h.caller.story.editThread({ childId, storyId }),
        },
        {
            name: "finalise",
            status: "ready_for_review",
            call: (childId, storyId) =>
                h.caller.story.finalise({ childId, storyId }),
        },
    ];

    it.each(REFUSED)(
        "story.$name refuses a Film Story with a reason that names the Form",
        async ({ status, call }) => {
            const child = await createChild();
            const storyId = await seedStory(h.db, child.id, {
                form: "film",
                status,
            });
            await expect(call(child.id, storyId)).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
                message: expect.stringContaining("Film"),
            });
        },
    );

    it("story.revise refuses a Film Story even when a Book row points at it", async () => {
        // A Film never finalises into a Book, so this row cannot arise through
        // the caller; it is seeded so the Revision door is proven shut on the
        // Form itself and not only on the absence of a Book.
        const child = await createChild();
        const storyId = await seedStory(h.db, child.id, {
            form: "film",
            status: "ready_for_review",
        });
        const read = await h.caller.story.get({ childId: child.id, storyId });
        const [row] = await h.db
            .insert(book)
            .values({
                childId: child.id,
                storyId,
                content: {
                    title: null,
                    dedication: null,
                    parentLetter: null,
                    pages: [],
                    coverKey: null,
                    skeletonVersionId: null,
                    profileVersionId: read.profileVersionId,
                },
            })
            .returning();
        await expect(
            h.caller.story.revise({ childId: child.id, bookId: row!.id }),
        ).rejects.toMatchObject({
            code: "PRECONDITION_FAILED",
            message: expect.stringContaining("Film"),
        });
    });

    it("a Conversation records its Form, and the list can be filtered by it", async () => {
        const child = await createChild();
        await seedConversation(h.db, child.id, { said: "A book telling." });
        await seedConversation(h.db, child.id, {
            said: "A film telling.",
            form: "film",
        });

        const all = await h.caller.story.conversations({ childId: child.id });
        expect(all.map((row) => [row.title, row.form])).toEqual(
            expect.arrayContaining([
                ["A book telling.", "book"],
                ["A film telling.", "film"],
            ]),
        );

        const films = await h.caller.story.conversations({
            childId: child.id,
            form: "film",
        });
        expect(films.map((row) => row.title)).toEqual(["A film telling."]);

        const books = await h.caller.story.conversations({
            childId: child.id,
            form: "book",
        });
        expect(books.map((row) => row.title)).toEqual(["A book telling."]);
    });

    it("a Conversation opened by talking in the Book flow has Form book", async () => {
        const child = await createChild();
        const opening = "Ayla starts a new school on Monday and is dreading it.";
        h.ai.stubText(opening, ALLOW);
        h.ai.stubText("The conversation so far:", {
            summary: "A first day at a new school.",
            notes: [],
            reply: "What worries her most?",
        });
        const result = await h.caller.story.converse({
            childId: child.id,
            text: opening,
        });
        const thread = await h.caller.story.conversation({
            childId: child.id,
            conversationId: result.conversationId,
        });
        expect(thread.form).toBe("book");
    });

    it("the Form chosen on the Blueprint is recorded without creating a Story, and read back", async () => {
        const child = await createChild();
        const conversationId = await seedConversation(h.db, child.id, {
            said: "A telling, not yet decided.",
        });
        await h.caller.story.chooseForm({
            childId: child.id,
            conversationId,
            form: "film",
        });
        const chosen = await h.caller.story.conversation({
            childId: child.id,
            conversationId,
        });
        expect(chosen.form).toBe("film");
        expect(chosen.storyId).toBeNull();
        expect(
            await h.caller.story.listForChild({ childId: child.id }),
        ).toHaveLength(0);

        await h.caller.story.chooseForm({
            childId: child.id,
            conversationId,
            form: "book",
        });
        const back = await h.caller.story.conversation({
            childId: child.id,
            conversationId,
        });
        expect(back.form).toBe("book");
    });

    it("the Form cannot be chosen on a started thread", async () => {
        const child = await createChild();
        const conversationId = await seedConversation(h.db, child.id, {
            said: "A telling already made.",
            status: "started",
        });
        await expect(
            h.caller.story.chooseForm({
                childId: child.id,
                conversationId,
                form: "film",
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("story.start refuses a Film Conversation: a thread is never handed to the other flow", async () => {
        const child = await createChild();
        const conversationId = await seedConversation(h.db, child.id, {
            said: "A film telling.",
            form: "film",
        });
        await expect(
            h.caller.story.start(
                startComposedStory(child.id, "short", conversationId),
            ),
        ).rejects.toMatchObject({
            code: "PRECONDITION_FAILED",
            message: expect.stringContaining("Film"),
        });
    });
});
