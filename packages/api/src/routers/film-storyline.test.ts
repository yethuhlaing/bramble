import { story } from "@bramble/db/schema/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import {
    confirmedFilm,
    createFilmChild,
    filmJobHandlers,
    drawStoryboard,
} from "../testing/film-fixture";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import { promptFor, STORY_ARC } from "../testing/story-fixture";

/**
 * The Storyline on a Film (SM3, SM4). A Film shares the Book's Arc
 * machinery, so it is planned with a Shape, freezes the Storyline when it is
 * made, and hands the Takeaway to the last Page's writer only.
 */

const COMPOSE_KEY = "Plan this book in exactly";
const TOPIC_KEY = "Which topic is this situation about";
const TAKEAWAY = "I can walk in even when my tummy is tight.";

describe("film router — the Storyline (SM3, SM4)", () => {
    let h: AuthedHarness;

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: filmJobHandlers(() => h),
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    /** A Film planned with the composer and classifier saying so. */
    async function plannedFilm(childId: string, topic: string) {
        h.ai.stubText(TOPIC_KEY, { topic });
        h.ai.stubText(COMPOSE_KEY, {
            shape: "challenge",
            premise: "Ayla wants to walk into her new class on her own.",
            takeaway: TAKEAWAY,
            ...STORY_ARC,
        });
        return confirmedFilm(h, childId);
    }

    async function frozen(storyId: string) {
        const [row] = await h.db
            .select({ blueprint: story.blueprint })
            .from(story)
            .where(eq(story.id, storyId));
        return row?.blueprint ?? null;
    }

    it("freezes the Storyline on a Film when it is made, and hands the Takeaway to the last Page alone", async () => {
        const childId = await createFilmChild(h);
        const { storyId, conversationId } = await plannedFilm(
            childId,
            "school",
        );

        const shown = await h.caller.film.blueprint({
            childId,
            conversationId,
        });
        expect(shown.blueprint.storyline).toMatchObject({
            shape: "challenge",
            takeaway: TAKEAWAY,
            locked: false,
        });

        await drawStoryboard(h, childId, storyId);
        expect((await frozen(storyId))?.storyline).toEqual(
            shown.blueprint.storyline,
        );

        const prompts = STORY_ARC.beats.map((beat) =>
            h.ai.textCalls
                .filter((call) => call.prompt.includes(promptFor(beat.id)))
                .map((call) => call.prompt),
        );
        expect(prompts.at(-1)!.some((p) => p.includes(TAKEAWAY))).toBe(true);
        for (const earlier of prompts.slice(0, -1)) {
            expect(earlier.length).toBeGreaterThan(0);
            expect(earlier.some((p) => p.includes(TAKEAWAY))).toBe(false);
        }
    });

    it("freezes a locked Storyline on a Film about a heavy topic, with no Takeaway for any writer", async () => {
        const childId = await createFilmChild(h);
        const { storyId } = await plannedFilm(childId, "separation");

        await drawStoryboard(h, childId, storyId);
        expect((await frozen(storyId))?.storyline).toMatchObject({
            shape: "hard_feeling",
            takeaway: null,
            locked: true,
        });
        expect(
            h.ai.textCalls.some((call) => call.prompt.includes(TAKEAWAY)),
        ).toBe(false);
    });
});
