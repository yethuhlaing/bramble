import { generationEvent } from "@bramble/db/schema/generation";
import { ARC_BEAT_COUNTS, fallbackArc } from "@bramble/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    seedConversation,
    STORY_BRIEF,
    STORY_PROFILE,
    STORY_SITUATION,
} from "../testing/story-fixture";

/**
 * E17.5 under ADR 0009 — the agent writes the plan, through the one seam:
 * the tRPC caller.
 *
 * The Blueprint used to be the pinned Skeleton printed out: the same six
 * stock sentences for every child with the same Scenario, which read like a
 * lookup because it was one. Now the agent writes the whole arc from the
 * Brief, and these tests are what bound that. The ones that matter most are
 * about what it cannot do: run short or long, say something this Child must
 * not read, or leave a Guardian with an error instead of a plan.
 */

/** The marker the composing prompt carries, for the fake to key on. */
const COMPOSE_KEY = "Plan this book in exactly";

const beat = (n: number) => ({
    id: `beat-${n}`,
    label: `Beat ${n}`,
    line: `Ayla does the ${n}th thing, in her own week.`,
});

const SIX = Array.from({ length: 6 }, (_, index) => beat(index + 1));

/**
 * The Storyline half of a composition (SM3). These tests were written
 * against Hard feeling, which carries no Takeaway.
 */
const HARD_FEELING_STORYLINE = {
    shape: "hard_feeling",
    premise: "Ayla is nervous about the deep end.",
    takeaway: "",
};

describe("story router — composing the Blueprint (E17.5, ADR 0009)", () => {
    let h: AuthedHarness;

    async function createChild(extra: Record<string, unknown> = {}) {
        const view = await h.caller.child.create({
            ...STORY_PROFILE,
            ...extra,
        });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    const plan = (childId: string, extra: Record<string, unknown> = {}) =>
        h.caller.story.plan({
            childId,
            kind: "short" as const,
            brief: STORY_BRIEF,
            ...extra,
        });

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
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    it("writes a plan for this child, from what the parent actually said", async () => {
        const child = await createChild();
        h.ai.stubText(COMPOSE_KEY, {
            ...HARD_FEELING_STORYLINE,
            title: "The Deep End",
            beats: SIX,
        });

        // The Guardian's own words come from the thread now, not from the
        // caller: the Conversation is kept, so `plan` reads it rather than
        // being handed a transcript it cannot check.
        const result = await plan(child.id, {
            conversationId: await seedConversation(h.db, child.id, {
                said: "She hides her swim bag behind the sofa.",
            }),
        });

        expect(result.blueprint.title).toBe("The Deep End");
        expect(result.blueprint.composed).toBe(true);
        expect(result.blueprint.arc.map((step) => step.line)).toEqual(
            SIX.map((step) => step.line),
        );
        expect(result.arc.beats).toHaveLength(ARC_BEAT_COUNTS.short);

        // The agent is given the Brief and the Guardian's own words.
        const call = h.ai.textCalls.find((c) => c.prompt.includes(COMPOSE_KEY));
        expect(call?.prompt).toContain(STORY_BRIEF.summary);
        expect(call?.prompt).toContain("hides her swim bag behind the sofa");
        expect(call?.prompt).toContain("Ayla, she/her, age band 5-7");
    });

    it("cannot run the Story short or long (ADR 0004)", async () => {
        const child = await createChild();
        h.ai.stubText(COMPOSE_KEY, {
            ...HARD_FEELING_STORYLINE,
            title: "Too short",
            beats: SIX.slice(0, 2),
        });

        const result = await plan(child.id);

        // A Short Story is a complete six-page arc and never a long one cut
        // off, so "write two pages" is not expressible: the typed contract
        // fixes the length exactly, and an answer that misses it is no
        // answer at all. What a Guardian gets is the plain arc, complete.
        expect(result.blueprint.arc).toHaveLength(ARC_BEAT_COUNTS.short);
        expect(result.blueprint.composed).toBe(false);
        expect(result.blueprint.arc.map((step) => step.line)).toEqual(
            fallbackArc("short").map((beat) => beat.line),
        );
    });

    it("keeps the agent's order, and makes duplicate ids unique rather than dropping a page", async () => {
        const child = await createChild();
        h.ai.stubText(COMPOSE_KEY, {
            ...HARD_FEELING_STORYLINE,
            title: "The Deep End",
            beats: SIX.map((step) => ({ ...step, id: "same" })),
        });

        const result = await plan(child.id);
        const ids = result.blueprint.arc.map((step) => step.beatId);
        expect(new Set(ids).size).toBe(ARC_BEAT_COUNTS.short);
        expect(result.blueprint.arc.map((step) => step.line)).toEqual(
            SIX.map((step) => step.line),
        );
    });

    it("never shows a line that names one of this Child's Sensitivities", async () => {
        const child = await createChild({
            sensitivities: {
                topicsToAvoid: ["hospital"],
                wordsToAvoid: [],
                knownTriggers: [],
            },
        });
        h.ai.stubText(COMPOSE_KEY, {
            ...HARD_FEELING_STORYLINE,
            title: "The Deep End",
            beats: SIX.map((step, index) =>
                index === 2
                    ? { ...step, line: "Ayla thinks about the hospital." }
                    : step,
            ),
        });

        const result = await plan(child.id);

        // The refused line is replaced by the plain arc's line for its
        // position — never surfaced, and never an error a Guardian reads.
        expect(result.blueprint.arc[2]?.source).toBe("authored");
        expect(result.blueprint.arc[2]?.line).not.toContain("hospital");
        expect(result.blueprint.arc[1]?.source).toBe("composed");
        expect(result.arc.beats[2]?.line).not.toContain("hospital");

        // But it is recorded: a refused line is the signal that an agent is
        // drifting towards something a Child must not read.
        const audited = await h.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.childId, child.id));
        const row = audited.find((entry) => entry.kind === "blueprint");
        expect(JSON.stringify(row?.outputs)).toContain("sensitive");
    });

    it("is still a Blueprint when the agent cannot be reached", async () => {
        const child = await createChild();
        h.ai.failNext(COMPOSE_KEY, "server_error", "model unavailable");

        const result = await plan(child.id);

        // A Guardian gets a plain, complete plan they can correct — never a
        // screen that says the product is broken.
        expect(result.blueprint.arc).toHaveLength(ARC_BEAT_COUNTS.short);
        expect(result.blueprint.composed).toBe(false);
        expect(result.blueprint.title).toBe("A story for Ayla");
        expect(result.blueprint.arc.every((step) => step.line.length > 0)).toBe(
            true,
        );
    });

    it("gates a Guardian's correction exactly as a Conversation turn is gated", async () => {
        const child = await createChild();
        await expect(
            plan(child.id, {
                revision: {
                    instruction: "She said she wants to hurt herself.",
                    current: { title: "The Deep End", beats: SIX },
                },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        // Routed before the agent was paid for.
        expect(
            h.ai.textCalls.filter((c) => c.prompt.includes(COMPOSE_KEY)),
        ).toHaveLength(0);
    });

    it("rewrites the whole plan from a correction the Guardian reads back", async () => {
        const child = await createChild();
        const instruction = "Gentler at the end, please.";
        h.ai.stubText(instruction, ALLOW);
        h.ai.stubText(COMPOSE_KEY, {
            ...HARD_FEELING_STORYLINE,
            title: "The Deep End",
            beats: SIX.map((step, index) =>
                index === 5
                    ? { ...step, line: "Ayla falls asleep, warm and held." }
                    : step,
            ),
        });

        const result = await plan(child.id, {
            revision: {
                instruction,
                current: { title: "The Deep End", beats: SIX },
            },
        });

        expect(result.blueprint.arc[5]?.line).toBe(
            "Ayla falls asleep, warm and held.",
        );

        // The agent is shown the plan it is correcting, and told to change
        // only what was asked.
        const call = h.ai.textCalls.find((c) => c.prompt.includes(COMPOSE_KEY));
        expect(call?.prompt).toContain(instruction);
        expect(call?.prompt).toContain(SIX[0]!.line);
        expect(call?.prompt).toContain("ids included");
    });

    it("plans a Template's Brief with no conversation behind it", async () => {
        const child = await createChild();
        h.ai.stubText(COMPOSE_KEY, {
            ...HARD_FEELING_STORYLINE,
            title: "The Deep End",
            beats: SIX,
        });

        const result = await plan(child.id, {
            brief: {
                summary: "For the weeks around starting somewhere new.",
                notes: [
                    { label: "What is the worry?", value: "the new classroom" },
                ],
            },
        });

        expect(result.blueprint.composed).toBe(true);
        const call = h.ai.textCalls.find((c) => c.prompt.includes(COMPOSE_KEY));
        expect(call?.prompt).toContain("the new classroom");
        // Nothing in the prompt says a conversation happened, because none did.
        expect(call?.prompt).not.toContain("The conversation it came from");
    });

    it("carries the confirmed plan into the Story and into the page it plans", async () => {
        const child = await createChild();
        h.ai.stubText(COMPOSE_KEY, {
            ...HARD_FEELING_STORYLINE,
            title: "The Deep End",
            beats: SIX,
        });
        const planned = await plan(child.id);

        const started = await h.caller.story.start({
            childId: child.id,
            kind: "short",
            brief: STORY_BRIEF,
            arc: planned.arc,
            conversationId: await seedConversation(h.db, child.id, {
                said: STORY_SITUATION,
            }),
        });

        // What steers each page is exactly the plan the Guardian confirmed:
        // a composed page has no authored text, so the line is the whole of
        // what it is written from.
        //
        // The pre-gate is keyed on the Situation, which appears nowhere in a
        // page's prompt — the Brief's summary does, so keying on that would
        // shadow every page.
        h.ai.stubText(STORY_SITUATION, ALLOW);
        SIX.forEach((_step, index) => {
            const text = `Page ${index + 1}. Ayla carries on.`;
            h.ai.stubText(`This is page ${index + 1} of 6`, {
                narration: text,
            });
            h.ai.stubText(text, ALLOW);
        });
        h.ai.stubText("one warm sentence to the child", {
            dedication: "For Ayla.",
        });
        h.ai.stubText("The Deep End", ALLOW);
        h.ai.stubText("Parent Letter", {
            whatItDoes: "Explains.",
            howToUse: "Read it.",
            promptOne: "One?",
            promptTwo: "Two?",
            promptThree: "Three?",
        });
        h.ai.stubText("Explains.", ALLOW);

        await h.caller.story.generate({
            childId: child.id,
            storyId: started.id,
        });
        const after = await h.caller.story.get({
            childId: child.id,
            storyId: started.id,
        });
        expect(after.status).toBe("ready_for_review");

        const pagePrompt = h.ai.textCalls.find((c) =>
            c.prompt.includes("This is page 3 of 6"),
        );
        expect(pagePrompt?.prompt).toContain(SIX[2]!.line);
    });
});
