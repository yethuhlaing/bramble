import { creditLedger } from "@bramble/db/schema/credit";
import { page, story } from "@bramble/db/schema/story";
import { MOTION_NOTE_MAX_LENGTH } from "@bramble/story";
import { and, asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { RETRY_BUDGETS } from "../tier";
import {
    confirmedFilm,
    createFilmChild,
    drawStoryboard,
    filmJobHandlers,
} from "../testing/film-fixture";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import { STORY_PROFILE } from "../testing/story-fixture";

/**
 * The Storyboard (SM18): redraw one still within the illustration retry
 * budget, edit one Motion Note under the same checks as an Arc line, both
 * free, both only while the Film waits at its Storyboard. Through the
 * caller, with the Film jobs run inline.
 */

describe("Storyboard: redraw a still, edit a Motion Note (SM18)", () => {
    let h: AuthedHarness;

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: filmJobHandlers(() => h),
        });
    });

    /** A Film waiting at its Storyboard, for a Child who avoids "thunder". */
    async function atStoryboard() {
        const childId = await createFilmChild(h, {
            ...STORY_PROFILE,
            sensitivities: {
                topicsToAvoid: [],
                wordsToAvoid: ["thunder"],
                knownTriggers: [],
            },
        });
        const { storyId } = await confirmedFilm(h, childId);
        const where = await drawStoryboard(h, childId, storyId);
        expect(where.status).toBe("storyboard");
        return { childId, storyId };
    }

    async function shots(storyId: string) {
        return h.db
            .select()
            .from(page)
            .where(eq(page.storyId, storyId))
            .orderBy(asc(page.pageNumber));
    }

    async function ledgerOn(storyId: string) {
        return h.db
            .select()
            .from(creditLedger)
            .where(eq(creditLedger.subjectId, storyId));
    }

    it("redrawing one Shot's still replaces that still only, counts against the budget and moves no Credits", async () => {
        const { childId, storyId } = await atStoryboard();
        const before = await shots(storyId);
        const charges = await ledgerOn(storyId);

        const redrawn = await h.caller.film.redrawStill({
            childId,
            storyId,
            shotNumber: 2,
        });

        const after = await shots(storyId);
        expect(after[1]!.artKey).not.toBe(before[1]!.artKey);
        for (const index of [0, 2, 3, 4, 5]) {
            expect(after[index]!.artKey).toBe(before[index]!.artKey);
        }
        expect(redrawn.stillUrl).toContain(after[1]!.artKey!);
        expect(redrawn.redrawsUsed).toBe(1);
        expect(await ledgerOn(storyId)).toEqual(charges);

        const board = await h.caller.film.storyboard({ childId, storyId });
        expect(board.redraws).toEqual({
            used: 1,
            remaining: RETRY_BUDGETS.free - 1,
        });
    });

    it("a redraw beyond the budget is refused and the still is unchanged", async () => {
        const { childId, storyId } = await atStoryboard();
        await h.db
            .update(story)
            .set({ illustrationRetryCount: RETRY_BUDGETS.free })
            .where(eq(story.id, storyId));
        const before = await shots(storyId);

        await expect(
            h.caller.film.redrawStill({ childId, storyId, shotNumber: 1 }),
        ).rejects.toMatchObject({
            code: "TOO_MANY_REQUESTS",
            message: "This Story has used its illustration retry budget",
        });

        expect((await shots(storyId))[0]!.artKey).toBe(before[0]!.artKey);
    });

    it("an edited Motion Note is stored and returned on the Storyboard, after leaving and coming back", async () => {
        const { childId, storyId } = await atStoryboard();
        const note = "Ayla lifts her bag onto her shoulder.";

        await h.caller.film.editMotionNote({
            childId,
            storyId,
            shotNumber: 4,
            motionNote: note,
        });

        const board = await h.caller.film.storyboard({ childId, storyId });
        expect(board.shots[3]!.motionNote).toBe(note);
        const [row] = await h.db
            .select({ motionNote: page.motionNote })
            .from(page)
            .where(and(eq(page.storyId, storyId), eq(page.pageNumber, 4)));
        expect(row!.motionNote).toBe(note);
    });

    it("a Motion Note with a Sensitivities term, or over the cap, is refused and the previous one stands", async () => {
        const { childId, storyId } = await atStoryboard();
        const before = (await shots(storyId))[0]!.motionNote;

        await expect(
            h.caller.film.editMotionNote({
                childId,
                storyId,
                shotNumber: 1,
                motionNote: "Thunder shakes the window.",
            }),
        ).rejects.toMatchObject({
            code: "BAD_REQUEST",
            message: expect.stringContaining("list of things to avoid"),
        });
        await expect(
            h.caller.film.editMotionNote({
                childId,
                storyId,
                shotNumber: 1,
                motionNote: "a".repeat(MOTION_NOTE_MAX_LENGTH + 1),
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });

        expect((await shots(storyId))[0]!.motionNote).toBe(before);
    });

    it("redraw and edit are refused for a Story not waiting at Storyboard", async () => {
        const { childId, storyId } = await atStoryboard();
        await h.caller.film.animate({ childId, storyId });
        const where = await h.caller.film.get({ childId, storyId });
        expect(where.status).not.toBe("storyboard");

        await expect(
            h.caller.film.redrawStill({ childId, storyId, shotNumber: 1 }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(
            h.caller.film.editMotionNote({
                childId,
                storyId,
                shotNumber: 1,
                motionNote: "Ayla waves.",
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
    });
});
