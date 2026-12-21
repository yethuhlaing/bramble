import { NARRATION_VOICES } from "@bramble/ai/voices";
import { story } from "@bramble/db/schema/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { forkedFilm, plannedThread } from "../testing/film-fixture";
import {
    buy,
    createAuthedHarness,
    type AuthedHarness,
} from "../testing/fixtures";
import {
    seedConversation,
    startComposedStory,
    STORY_ARC,
    STORY_PROFILE,
    STORY_SITUATION,
} from "../testing/story-fixture";

/**
 * FM4 (ADR 0013, amended): the Film flow's router. One Conversation is
 * talked and planned through the Story router; on the Blueprint the
 * Guardian chooses Film, and `film.start` forks the thread. From there a
 * Film is configured before and never edited after: every Story Setting
 * plus the Voice and Ambience are confirmed, and it generates. One test per
 * acceptance criterion, at the one seam: the tRPC caller.
 */

const CONFIRMED = {
    settings: {
        format: "landscape",
        mood: "brave",
        setting: "adventure",
        light: "dusk",
        season: "autumn",
    },
    voice: NARRATION_VOICES[1]!.id,
    ambience: false,
} as const;

describe("film router (FM4)", () => {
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
        return view.id;
    }

    describe("the fork", () => {
        it("forks a planned Conversation into a draft Film Story and marks the thread film", async () => {
            const childId = await createChild();
            const conversationId = await plannedThread(h, childId);
            const before = await h.caller.story.conversation({
                childId,
                conversationId,
            });
            expect(before.form).toBe("book");
            expect(before.storyId).toBeNull();

            const forked = await h.caller.film.start({
                childId,
                conversationId,
                kind: "short",
            });
            expect(forked.conversationId).toBe(conversationId);
            const read = await h.caller.film.get({
                childId,
                storyId: forked.storyId,
            });
            expect(read.status).toBe("draft");
            expect(read.kind).toBe("short");
            const thread = await h.caller.story.conversation({
                childId,
                conversationId,
            });
            expect(thread.form).toBe("film");
            expect(thread.storyId).toBe(forked.storyId);
            expect(thread.status).toBe("ready");
        });

        it("forking the same thread twice returns the same draft Story", async () => {
            const childId = await createChild();
            const first = await forkedFilm(h, childId);
            const second = await h.caller.film.start({
                childId,
                conversationId: first.conversationId,
                kind: "short",
            });
            expect(second).toEqual(first);
            const rows = await h.db
                .select({ id: story.id })
                .from(story)
                .where(eq(story.childId, childId));
            expect(rows).toHaveLength(1);
        });

        it("is refused on a thread with no Brief", async () => {
            const childId = await createChild();
            const conversationId = await seedConversation(h.db, childId, {
                status: "open",
                brief: null,
            });
            await expect(
                h.caller.film.start({ childId, conversationId, kind: "short" }),
            ).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
                message: expect.stringContaining("Tell the story first"),
            });
        });

        it("is refused on a thread with no plan", async () => {
            const childId = await createChild();
            const conversationId = await seedConversation(h.db, childId);
            await expect(
                h.caller.film.start({ childId, conversationId, kind: "short" }),
            ).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
                message: expect.stringContaining("no plan"),
            });
        });

        it("is refused on a started thread, a routed thread and a thread with a Book", async () => {
            const childId = await createChild();
            const started = await seedConversation(h.db, childId, {
                status: "started",
            });
            await expect(
                h.caller.film.start({
                    childId,
                    conversationId: started,
                    kind: "short",
                }),
            ).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
                message: expect.stringContaining("already being made"),
            });

            const routed = await seedConversation(h.db, childId, {
                status: "routed",
            });
            await expect(
                h.caller.film.start({
                    childId,
                    conversationId: routed,
                    kind: "short",
                }),
            ).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
                message: expect.stringContaining("routed"),
            });

            const conversationId = await plannedThread(h, childId);
            await h.caller.story.start(
                startComposedStory(childId, "short", conversationId),
            );
            await expect(
                h.caller.film.start({ childId, conversationId, kind: "short" }),
            ).rejects.toMatchObject({
                code: "CONFLICT",
                message: expect.stringContaining("already made a story"),
            });
        });

        it("a forked thread is refused by the Book's start", async () => {
            const childId = await createChild();
            const { conversationId } = await forkedFilm(h, childId);
            await expect(
                h.caller.story.start(
                    startComposedStory(childId, "short", conversationId),
                ),
            ).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
                message: expect.stringContaining("Film"),
            });
        });

        it("a thread under another Child is NOT_FOUND", async () => {
            const childId = await createChild();
            const conversationId = await plannedThread(h, childId);
            const stranger = await createAuthedHarness({ name: "Stranger" });
            await expect(
                stranger.caller.film.start({
                    childId,
                    conversationId,
                    kind: "short",
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            const other = await createChild();
            await expect(
                h.caller.film.start({
                    childId: other,
                    conversationId,
                    kind: "short",
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("the free tier forks a short Film; a full one needs Credits bought", async () => {
            const childId = await createChild();
            const conversationId = await plannedThread(h, childId);
            await expect(
                h.caller.film.start({ childId, conversationId, kind: "full" }),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });
            await buy(h);
            const forked = await h.caller.film.start({
                childId,
                conversationId,
                kind: "full",
            });
            const read = await h.caller.film.get({
                childId,
                storyId: forked.storyId,
            });
            expect(read.kind).toBe("full");
        });
    });

    describe("after the fork", () => {
        it("a Film Story cannot be generated until settings and Voice are confirmed", async () => {
            const childId = await createChild();
            const { storyId, conversationId } = await forkedFilm(h, childId);

            await expect(
                h.caller.film.generate({ childId, storyId }),
            ).rejects.toMatchObject({
                code: "PRECONDITION_FAILED",
                message: expect.stringContaining("confirm"),
            });
            expect(h.jobs.published).toHaveLength(0);

            await h.caller.film.confirmSettings({
                childId,
                conversationId,
                ...CONFIRMED,
            });
            const result = await h.caller.film.generate({ childId, storyId });
            expect(result).toEqual({ jobId: storyId, published: true });
            expect(h.jobs.published).toEqual([
                expect.objectContaining({
                    name: "film/generate",
                    data: expect.objectContaining({ storyId }),
                }),
            ]);
            const read = await h.caller.film.get({ childId, storyId });
            expect(read.status).toBe("generating");
            expect(read.jobId).toBe(storyId);
            const thread = await h.caller.story.conversation({
                childId,
                conversationId,
            });
            expect(thread.status).toBe("started");
        });

        it("the Blueprint offers the first committed Voice and Ambience on until chosen", async () => {
            const childId = await createChild();
            const { conversationId } = await forkedFilm(h, childId);
            const shown = await h.caller.film.blueprint({
                childId,
                conversationId,
            });
            expect(shown.settingsConfirmed).toBe(false);
            expect(shown.blueprint.voice).toBe(NARRATION_VOICES[0]!.id);
            expect(shown.blueprint.ambience).toBe(true);
            expect(shown.blueprint.kind).toBe("short");
            expect(shown.blueprint.arc).toHaveLength(STORY_ARC.beats.length);
            expect(shown.voices.map((voice) => voice.id)).toEqual(
                NARRATION_VOICES.map((voice) => voice.id),
            );
        });

        it("the frozen Blueprint on the Story equals what blueprint returned, Voice and Ambience included", async () => {
            const childId = await createChild();
            const { storyId, conversationId } = await forkedFilm(h, childId);
            await h.caller.film.confirmSettings({
                childId,
                conversationId,
                ...CONFIRMED,
            });
            const shown = await h.caller.film.blueprint({
                childId,
                conversationId,
            });
            expect(shown.settingsConfirmed).toBe(true);
            expect(shown.blueprint.voice).toBe(CONFIRMED.voice);
            expect(shown.blueprint.ambience).toBe(false);
            expect(shown.blueprint.settings).toEqual(CONFIRMED.settings);

            await h.caller.film.generate({ childId, storyId });

            const [row] = await h.db
                .select()
                .from(story)
                .where(eq(story.id, storyId));
            expect(row?.blueprint).toEqual(shown.blueprint);
            expect(row?.brief?.settings).toEqual(CONFIRMED.settings);
            const read = await h.caller.film.get({ childId, storyId });
            expect(read.blueprint).toEqual(shown.blueprint);
        });

        it("a Voice outside the committed list is refused", async () => {
            const childId = await createChild();
            const { conversationId } = await forkedFilm(h, childId);
            await expect(
                h.caller.film.confirmSettings({
                    childId,
                    conversationId,
                    ...CONFIRMED,
                    voice: "not-a-committed-voice",
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            const shown = await h.caller.film.blueprint({
                childId,
                conversationId,
            });
            expect(shown.settingsConfirmed).toBe(false);
        });

        it("a Crisis-routed Conversation is never forked and never reaches film.generate", async () => {
            const childId = await createChild();
            const turn = await h.caller.story.converse({
                childId,
                text: "She said she wants to kill herself and I do not know what to do.",
            });
            expect(turn.outcome).toBe("routed");
            expect(h.ai.textCalls).toHaveLength(0);

            await expect(
                h.caller.film.start({
                    childId,
                    conversationId: turn.conversationId,
                    kind: "short",
                }),
            ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
            await expect(
                h.caller.film.confirmSettings({
                    childId,
                    conversationId: turn.conversationId,
                    ...CONFIRMED,
                }),
            ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
            expect(h.jobs.published).toHaveLength(0);
        });

        it("a Book's thread and a Book's Story are not the Film flow's", async () => {
            const childId = await createChild();
            const book = await h.caller.story.start(startComposedStory(childId));
            await expect(
                h.caller.film.get({ childId, storyId: book.id }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            await expect(
                h.caller.film.generate({ childId, storyId: book.id }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            const bookThread = await seedConversation(h.db, childId, {
                said: STORY_SITUATION,
            });
            await expect(
                h.caller.film.blueprint({ childId, conversationId: bookThread }),
            ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
            await expect(
                h.caller.film.confirmSettings({
                    childId,
                    conversationId: bookThread,
                    ...CONFIRMED,
                }),
            ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
        });
    });
});
