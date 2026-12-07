import { NARRATION_VOICES } from "@bramble/ai/voices";
import { story } from "@bramble/db/schema/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    seedConversation,
    startComposedStory,
    STORY_BRIEF,
    STORY_PROFILE,
    STORY_SITUATION,
} from "../testing/story-fixture";

/**
 * FM4 (ADR 0013): the Film flow's router. A Film is configured before and
 * never edited after: the Guardian talks through the same Conversation,
 * confirms every Story Setting plus the Voice and Ambience on the
 * Blueprint, and generates. One test per acceptance criterion, at the one
 * seam: the tRPC caller.
 */

/** The marker every conversation prompt carries, for the fake to key on. */
const TURN_KEY = "The conversation so far:";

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

    /**
     * A Film telling, ready for its Blueprint: started, told in one turn
     * the agent found enough, and planned. The plan is the shared
     * `story.plan`; with no compose stub it falls back to the plain arc,
     * which is still a plan.
     */
    async function readyFilm(
        childId: string,
        kind: "short" | "full" = "short",
    ) {
        const started = await h.caller.film.start({ childId, kind });
        h.ai.stubText(STORY_SITUATION, ALLOW);
        h.ai.stubText(TURN_KEY, {
            summary: STORY_BRIEF.summary,
            notes: STORY_BRIEF.notes,
            reply: "I have enough. Shall I plan it?",
            enough: true,
        });
        const turn = await h.caller.film.converse({
            childId,
            conversationId: started.conversationId,
            text: STORY_SITUATION,
        });
        expect(turn.outcome).toBe("ready");
        await h.caller.story.plan({
            childId,
            kind,
            brief: STORY_BRIEF,
            conversationId: started.conversationId,
        });
        return started;
    }

    it("a Film Story cannot be generated until settings and Voice are confirmed", async () => {
        const childId = await createChild();
        const { storyId, conversationId } = await readyFilm(childId);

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
    });

    it("the Blueprint offers the first committed Voice and Ambience on until chosen", async () => {
        const childId = await createChild();
        const { conversationId } = await readyFilm(childId);
        const shown = await h.caller.film.blueprint({
            childId,
            conversationId,
        });
        expect(shown.settingsConfirmed).toBe(false);
        expect(shown.blueprint.voice).toBe(NARRATION_VOICES[0]!.id);
        expect(shown.blueprint.ambience).toBe(true);
        expect(shown.blueprint.kind).toBe("short");
        expect(shown.blueprint.arc).toHaveLength(6);
        expect(shown.voices.map((voice) => voice.id)).toEqual(
            NARRATION_VOICES.map((voice) => voice.id),
        );
    });

    it("the frozen Blueprint on the Story equals what blueprint returned, Voice and Ambience included", async () => {
        const childId = await createChild();
        const { storyId, conversationId } = await readyFilm(childId);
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
        const { conversationId } = await readyFilm(childId);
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

    it("a Crisis-routed Situation never reaches film.generate", async () => {
        const childId = await createChild();
        const started = await h.caller.film.start({ childId, kind: "short" });
        const turn = await h.caller.film.converse({
            childId,
            conversationId: started.conversationId,
            text: "She said she wants to kill herself and I do not know what to do.",
        });
        expect(turn.outcome).toBe("routed");
        expect(h.ai.textCalls).toHaveLength(0);

        await expect(
            h.caller.film.confirmSettings({
                childId,
                conversationId: started.conversationId,
                ...CONFIRMED,
            }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
        await expect(
            h.caller.film.generate({ childId, storyId: started.storyId }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
        expect(h.jobs.published).toHaveLength(0);
        const read = await h.caller.film.get({
            childId,
            storyId: started.storyId,
        });
        expect(read.status).toBe("draft");
    });

    it("the free tier makes a short Film; a full one needs the unlock", async () => {
        const childId = await createChild();
        await expect(
            h.caller.film.start({ childId, kind: "full" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        h.payments.setUnlocked(h.userId);
        const started = await h.caller.film.start({ childId, kind: "full" });
        const read = await h.caller.film.get({
            childId,
            storyId: started.storyId,
        });
        expect(read.kind).toBe("full");
    });

    it("a Book's conversation and a Book's Story are not the Film flow's", async () => {
        const childId = await createChild();
        const book = await h.caller.story.start(startComposedStory(childId));
        await expect(
            h.caller.film.get({ childId, storyId: book.id }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        const bookThread = await seedConversation(h.db, childId, {
            status: "open",
        });
        await expect(
            h.caller.film.converse({
                childId,
                conversationId: bookThread,
                text: STORY_SITUATION,
            }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    });

    it("a stranger cannot start a Film for a Child that is not theirs", async () => {
        const childId = await createChild();
        const stranger = await createAuthedHarness({ name: "Stranger" });
        await expect(
            stranger.caller.film.start({ childId, kind: "short" }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
});
