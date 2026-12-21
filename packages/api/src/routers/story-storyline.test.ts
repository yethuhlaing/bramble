import { storyConversation } from "@bramble/db/schema/conversation";
import { story } from "@bramble/db/schema/story";
import {
    ARC_BEAT_COUNTS,
    fallbackArc,
    PREMISE_MAX_LENGTH,
    SHAPES,
    TAKEAWAY_MAX_LENGTH,
} from "@bramble/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { balance } from "../credits";
import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    promptFor,
    seedConversation,
    STORY_ARC,
    STORY_BRIEF,
    STORY_PAGES,
    STORY_PROFILE,
    stubSafeStory,
} from "../testing/story-fixture";

/**
 * Shape, Storyline and Takeaway (SM3, SM4, SM5), through the one seam.
 *
 * The composer picks a Shape and writes a premise and a Takeaway; the
 * server decides the heavy-topic lock and keeps it on the thread; the
 * Guardian edits the premise and the Takeaway for free; the Takeaway
 * reaches the last Page's writer and no other. Assertions are on what the
 * procedures returned, what the database holds, and what the fake writer
 * was handed — never on prompt wording.
 */

/** The marker the composing prompt carries, for the fake to key on. */
const COMPOSE_KEY = "Plan this book in exactly";
/** The marker the topic classifier's prompt carries. */
const TOPIC_KEY = "Which topic is this situation about";

const MATHS_DAY = "She is nervous about maths day on Friday.";
const GRANDAD =
    "Her grandad died last week and she keeps asking where he went.";

const TAKEAWAY = "I can try again, one sum at a time.";
const PREMISE = "Ayla wants to get through maths day without freezing.";

/** A composition as the composer's contract takes it. */
const challenge = (extra: Record<string, unknown> = {}) => ({
    shape: "challenge",
    premise: PREMISE,
    takeaway: TAKEAWAY,
    ...STORY_ARC,
    ...extra,
});

describe("story router — Shape, Storyline and Takeaway (SM3–SM5)", () => {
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
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    async function createChild(extra: Record<string, unknown> = {}) {
        const view = await h.caller.child.create({
            ...STORY_PROFILE,
            ...extra,
        });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    /** A thread where the Guardian said `said`, planned as `topic`. */
    async function planned(
        childId: string,
        said: string,
        topic: string,
        composition: unknown = challenge(),
    ) {
        const conversationId = await seedConversation(h.db, childId, { said });
        // Registered before anything keyed on the Situation, so the
        // classifier and the composer find their own answers first.
        h.ai.stubText(TOPIC_KEY, { topic });
        h.ai.stubText(COMPOSE_KEY, composition);
        const result = await h.caller.story.plan({
            childId,
            kind: "short",
            brief: STORY_BRIEF,
            conversationId,
        });
        return { conversationId, ...result };
    }

    async function threadStoryline(conversationId: string) {
        const [row] = await h.db
            .select({ storyline: storyConversation.storyline })
            .from(storyConversation)
            .where(eq(storyConversation.id, conversationId));
        return row?.storyline ?? null;
    }

    async function storiesOf(childId: string) {
        return h.db.select().from(story).where(eq(story.childId, childId));
    }

    /* ----------------------------------------------------- SM3: composing */

    describe("composing a Storyline", () => {
        it("tells a maths day as a story with a Shape other than Hard feeling, a premise and a Takeaway", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");

            expect(result.blueprint.storyline).toEqual({
                shape: "challenge",
                premise: PREMISE,
                takeaway: TAKEAWAY,
                locked: false,
            });
            expect(result.storyline).toEqual(result.blueprint.storyline);
            expect(result.blueprint.arc.map((step) => step.line)).toEqual(
                STORY_ARC.beats.map((beat) => beat.line),
            );
            // The lock is kept with the plan, on the server.
            expect(await threadStoryline(result.conversationId)).toEqual(
                result.storyline,
            );

            // And the free re-render returns it too.
            const again = await h.caller.story.blueprint({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
            });
            expect(again.blueprint.storyline).toEqual(result.storyline);
        });

        it("holds a Story about a death to Hard feeling with no Takeaway, even when the composer says Challenge", async () => {
            const child = await createChild();
            const result = await planned(child.id, GRANDAD, "loss_or_death");

            expect(result.blueprint.storyline).toMatchObject({
                shape: "hard_feeling",
                takeaway: null,
                locked: true,
            });
            // The Challenge composition, invented events and all, is not
            // used: the plan is Hard feeling's plain arc.
            expect(result.blueprint.composed).toBe(false);
            expect(result.blueprint.arc.map((step) => step.line)).toEqual(
                fallbackArc("short", "hard_feeling").map((beat) => beat.line),
            );
            expect(await threadStoryline(result.conversationId)).toMatchObject({
                locked: true,
                shape: "hard_feeling",
            });
        });

        it("locks a Story whose Situation could not be classified", async () => {
            const child = await createChild();
            const conversationId = await seedConversation(h.db, child.id, {
                said: MATHS_DAY,
            });
            h.ai.failNext(TOPIC_KEY, "server_error", "classifier down");
            h.ai.stubText(COMPOSE_KEY, challenge());
            const result = await h.caller.story.plan({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                conversationId,
            });
            expect(result.storyline).toMatchObject({
                shape: "hard_feeling",
                locked: true,
            });
        });

        it("never shows a premise or Takeaway naming one of the Child's Sensitivities", async () => {
            const child = await createChild({
                sensitivities: {
                    topicsToAvoid: [],
                    wordsToAvoid: ["freezing"],
                    knownTriggers: [],
                },
            });
            const result = await planned(
                child.id,
                MATHS_DAY,
                "school",
                challenge({ takeaway: "No more freezing for me." }),
            );

            const { storyline } = result.blueprint;
            expect(storyline.shape).toBe("challenge");
            expect(storyline.premise).not.toMatch(/freezing/i);
            expect(storyline.takeaway).toBe(SHAPES.challenge.fallbackTakeaway);
            expect(JSON.stringify(result.storyline)).not.toMatch(/freezing/i);
            // Recorded for the audit, as a refused Arc line is.
            expect(
                result.blueprint.rejected.map((entry) => entry.beatId),
            ).toEqual(["premise", "takeaway"]);
        });

        it("falls back to the plain arc of the chosen Shape when the contract rejects a composition", async () => {
            const child = await createChild();
            const result = await planned(
                child.id,
                MATHS_DAY,
                "school",
                challenge({ beats: STORY_ARC.beats.slice(0, 2) }),
            );

            expect(result.blueprint.composed).toBe(false);
            expect(result.blueprint.storyline.shape).toBe("challenge");
            expect(result.blueprint.arc).toHaveLength(ARC_BEAT_COUNTS.short);
            expect(result.blueprint.arc.map((step) => step.line)).toEqual(
                fallbackArc("short", "challenge").map((beat) => beat.line),
            );
            expect(result.blueprint.storyline.takeaway).toBe(
                SHAPES.challenge.fallbackTakeaway,
            );
        });
    });

    /* --------------------------------------------- SM3: confirm and freeze */

    describe("confirming a Storyline", () => {
        it("refuses a locked Blueprint confirmed with another Shape or with a Takeaway, and starts nothing", async () => {
            const child = await createChild();
            const result = await planned(child.id, GRANDAD, "loss_or_death");
            const confirm = (storyline: Record<string, unknown>) =>
                h.caller.story.start({
                    childId: child.id,
                    kind: "short",
                    brief: STORY_BRIEF,
                    arc: result.arc,
                    conversationId: result.conversationId,
                    storyline: {
                        ...result.storyline,
                        ...storyline,
                    } as typeof result.storyline,
                });

            await expect(confirm({ shape: "challenge" })).rejects.toMatchObject(
                { code: "BAD_REQUEST" },
            );
            await expect(
                confirm({ takeaway: "Be brave about it." }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            expect(await storiesOf(child.id)).toHaveLength(0);
        });

        it("freezes the Storyline and the lock on a Book at confirmation", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            const started = await h.caller.story.start({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
                storyline: result.storyline,
            });
            expect(started.blueprint?.storyline).toEqual({
                shape: "challenge",
                premise: PREMISE,
                takeaway: TAKEAWAY,
                locked: false,
            });

            const other = await createChild();
            const heavy = await planned(other.id, GRANDAD, "loss_or_death");
            const locked = await h.caller.story.start({
                childId: other.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: heavy.arc,
                conversationId: heavy.conversationId,
            });
            expect(locked.blueprint?.storyline).toMatchObject({
                shape: "hard_feeling",
                takeaway: null,
                locked: true,
            });
        });

        it("tells a Story with no conversation behind it as Hard feeling", async () => {
            const child = await createChild();
            const started = await h.caller.story.start({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: STORY_ARC,
            });
            expect(started.blueprint?.storyline).toMatchObject({
                shape: "hard_feeling",
                takeaway: null,
                locked: true,
            });
            await expect(
                h.caller.story.start({
                    childId: child.id,
                    kind: "short",
                    brief: STORY_BRIEF,
                    arc: STORY_ARC,
                    storyline: {
                        shape: "challenge",
                        premise: PREMISE,
                        takeaway: TAKEAWAY,
                    },
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        });
    });

    /* ------------------------------------------- SM4: the last Page's line */

    describe("the Takeaway on the last Page", () => {
        /** The prompt each Page's writer was handed, by page number. */
        function writerPrompts(pageCount = STORY_ARC.beats.length) {
            return Array.from({ length: pageCount }, (_, index) =>
                h.ai.textCalls
                    .filter((call) =>
                        call.prompt.includes(
                            promptFor(STORY_ARC.beats[index]!.id),
                        ),
                    )
                    .map((call) => call.prompt),
            );
        }

        async function generated(
            childId: string,
            started: { id: string },
            situation: string,
        ) {
            stubSafeStory(h, situation);
            await h.caller.story.generate({ childId, storyId: started.id });
            const after = await h.caller.story.get({
                childId,
                storyId: started.id,
            });
            expect(after.status).toBe("ready_for_review");
            return after;
        }

        it("hands a Challenge Story's Takeaway to the last Page's writer and to no other", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            const started = await h.caller.story.start({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
                storyline: result.storyline,
            });
            await generated(child.id, started, MATHS_DAY);

            const prompts = writerPrompts();
            expect(prompts.at(-1)!.length).toBeGreaterThan(0);
            expect(prompts.at(-1)!.every((p) => p.includes(TAKEAWAY))).toBe(
                true,
            );
            for (const earlier of prompts.slice(0, -1)) {
                expect(earlier.length).toBeGreaterThan(0);
                expect(earlier.some((p) => p.includes(TAKEAWAY))).toBe(false);
            }

            // Regenerating the last Page hands it the Takeaway again;
            // regenerating any other Page does not.
            h.ai.reset();
            stubSafeStory(h, MATHS_DAY);
            await h.caller.story.regeneratePageText({
                childId: child.id,
                storyId: started.id,
                pageNumber: STORY_PAGES.length,
            });
            await h.caller.story.regeneratePageText({
                childId: child.id,
                storyId: started.id,
                pageNumber: 2,
            });
            const again = writerPrompts();
            expect(again.at(-1)!.some((p) => p.includes(TAKEAWAY))).toBe(true);
            expect(again[1]!.length).toBeGreaterThan(0);
            expect(again[1]!.some((p) => p.includes(TAKEAWAY))).toBe(false);
        });

        it("hands a Hard feeling Story's writers no Takeaway at all", async () => {
            const child = await createChild();
            const result = await planned(child.id, GRANDAD, "loss_or_death");
            const started = await h.caller.story.start({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
            });
            // A stored row claiming a Takeaway on a locked Story is not
            // believed: the lock wins over whatever the record says.
            const claimed = "Grown-ups should stop being sad.";
            await h.db
                .update(story)
                .set({
                    blueprint: {
                        ...started.blueprint!,
                        storyline: {
                            ...started.blueprint!.storyline!,
                            takeaway: claimed,
                        },
                    },
                })
                .where(eq(story.id, started.id));

            await generated(child.id, started, GRANDAD);

            const fallbacks = Object.values(SHAPES)
                .map((shape) => shape.fallbackTakeaway)
                .filter((line): line is string => line !== null);
            for (const prompts of writerPrompts()) {
                for (const prompt of prompts) {
                    expect(prompt).not.toContain(claimed);
                    for (const line of fallbacks) {
                        expect(prompt).not.toContain(line);
                    }
                }
            }
        });
    });

    /* -------------------------------------------------- SM5: editing it */

    describe("editing the Storyline", () => {
        it("returns an edited premise and Takeaway and freezes them on the Story", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            const calls = {
                text: h.ai.textCalls.length,
                image: h.ai.imageCalls.length,
                speech: h.ai.speechCalls.length,
            };

            const edited = await h.caller.story.editStoryline({
                childId: child.id,
                conversationId: result.conversationId,
                edit: {
                    premise: "Ayla wants to say her times tables out loud.",
                    takeaway: "Slow is still doing it.",
                },
            });
            expect(edited.storyline).toEqual({
                shape: "challenge",
                premise: "Ayla wants to say her times tables out loud.",
                takeaway: "Slow is still doing it.",
                locked: false,
            });
            expect(edited.takeawayReplaced).toBe(false);

            // Free: no model of any kind was called.
            expect(h.ai.textCalls).toHaveLength(calls.text);
            expect(h.ai.imageCalls).toHaveLength(calls.image);
            expect(h.ai.speechCalls).toHaveLength(calls.speech);

            const shown = await h.caller.story.blueprint({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
            });
            expect(shown.blueprint.storyline).toEqual(edited.storyline);

            const started = await h.caller.story.start({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
                storyline: edited.storyline,
            });
            expect(started.blueprint?.storyline).toEqual(edited.storyline);
        });

        it("replaces a Takeaway naming a Sensitivity with the plain one, at edit and at confirm", async () => {
            const child = await createChild({
                sensitivities: {
                    topicsToAvoid: [],
                    wordsToAvoid: ["shouting"],
                    knownTriggers: [],
                },
            });
            const result = await planned(child.id, MATHS_DAY, "school");

            const edited = await h.caller.story.editStoryline({
                childId: child.id,
                conversationId: result.conversationId,
                edit: { takeaway: "Shouting the answer is fine." },
            });
            expect(edited.storyline.takeaway).toBe(
                SHAPES.challenge.fallbackTakeaway,
            );
            expect(edited.takeawayReplaced).toBe(true);

            // A browser that hands it back anyway gets the same answer.
            const started = await h.caller.story.start({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
                storyline: {
                    ...edited.storyline,
                    takeaway: "Shouting the answer is fine.",
                },
            });
            expect(started.blueprint?.storyline?.takeaway).toBe(
                SHAPES.challenge.fallbackTakeaway,
            );
        });

        it("refuses a premise naming a Sensitivity, and the previous premise stands", async () => {
            const child = await createChild({
                sensitivities: {
                    topicsToAvoid: [],
                    wordsToAvoid: ["shouting"],
                    knownTriggers: [],
                },
            });
            const result = await planned(child.id, MATHS_DAY, "school");
            await expect(
                h.caller.story.editStoryline({
                    childId: child.id,
                    conversationId: result.conversationId,
                    edit: { premise: "Ayla stops the teacher shouting." },
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            expect(await threadStoryline(result.conversationId)).toEqual(
                result.storyline,
            );
        });

        it("handles an edit that trips Crisis Routing as any such line, and changes nothing", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            for (const edit of [
                { premise: "She said she wants to hurt herself." },
                { takeaway: "She wants to hurt herself." },
            ]) {
                await expect(
                    h.caller.story.editStoryline({
                        childId: child.id,
                        conversationId: result.conversationId,
                        edit,
                    }),
                ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            }
            expect(await threadStoryline(result.conversationId)).toEqual(
                result.storyline,
            );
        });

        it("refuses over-long input at the caps", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            for (const edit of [
                { premise: "a".repeat(PREMISE_MAX_LENGTH + 1) },
                { takeaway: "a".repeat(TAKEAWAY_MAX_LENGTH + 1) },
            ]) {
                await expect(
                    h.caller.story.editStoryline({
                        childId: child.id,
                        conversationId: result.conversationId,
                        edit,
                    }),
                ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            }
            expect(await threadStoryline(result.conversationId)).toEqual(
                result.storyline,
            );
        });

        it("refuses a Takeaway on a locked Blueprint, and still lets its premise be edited", async () => {
            const child = await createChild();
            const result = await planned(child.id, GRANDAD, "loss_or_death");
            await expect(
                h.caller.story.editStoryline({
                    childId: child.id,
                    conversationId: result.conversationId,
                    edit: { takeaway: "It will be fine." },
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });

            const edited = await h.caller.story.editStoryline({
                childId: child.id,
                conversationId: result.conversationId,
                edit: { premise: "Ayla misses Grandad and talks about him." },
            });
            expect(edited.storyline).toMatchObject({
                shape: "hard_feeling",
                premise: "Ayla misses Grandad and talks about him.",
                takeaway: null,
                locked: true,
            });
        });

        it("refuses an edit once the plan is a Story", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            await h.caller.story.start({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
                storyline: result.storyline,
            });
            await expect(
                h.caller.story.editStoryline({
                    childId: child.id,
                    conversationId: result.conversationId,
                    edit: { premise: "Something else." },
                }),
            ).rejects.toMatchObject({ code: "CONFLICT" });
        });
    });

    /* ------------------------------------------------ SM6: switching Shape */

    describe("switching the Shape", () => {
        const ADVENTURE_PREMISE =
            "Ayla sets out to find the lost number and brings it home.";
        const ADVENTURE_TAKEAWAY = "I can be brave with numbers.";
        const adventure = (extra: Record<string, unknown> = {}) => ({
            shape: "adventure",
            premise: ADVENTURE_PREMISE,
            takeaway: ADVENTURE_TAKEAWAY,
            ...STORY_ARC,
            ...extra,
        });

        async function threadPlan(conversationId: string) {
            const [row] = await h.db
                .select({
                    arc: storyConversation.arc,
                    storyline: storyConversation.storyline,
                })
                .from(storyConversation)
                .where(eq(storyConversation.id, conversationId));
            return row;
        }

        const switchTo = (
            childId: string,
            conversationId: string,
            shape: "hard_feeling" | "challenge" | "adventure" | "kindness",
        ) =>
            h.caller.story.switchShape({
                childId,
                kind: "short",
                brief: STORY_BRIEF,
                conversationId,
                shape,
            });

        it("recomposes a Challenge as an Adventure with its own premise, Takeaway and the same Beat count", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            expect(result.storyline.shape).toBe("challenge");

            h.ai.stubText(COMPOSE_KEY, adventure());
            const switched = await switchTo(
                child.id,
                result.conversationId,
                "adventure",
            );

            expect(switched.storyline).toEqual({
                shape: "adventure",
                premise: ADVENTURE_PREMISE,
                takeaway: ADVENTURE_TAKEAWAY,
                locked: false,
            });
            expect(switched.blueprint.composed).toBe(true);
            expect(switched.arc.beats).toHaveLength(ARC_BEAT_COUNTS.short);
            // What was shown is what the thread keeps, for the free
            // re-render and for confirmation.
            expect(await threadPlan(result.conversationId)).toEqual({
                arc: switched.arc,
                storyline: switched.storyline,
            });
        });

        it("drops the Takeaway when switched to Hard feeling", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");

            h.ai.stubText(COMPOSE_KEY, {
                ...STORY_ARC,
                shape: "hard_feeling",
                premise:
                    "Ayla feels the worry about maths day and is met in it.",
                takeaway: "",
            });
            const switched = await switchTo(
                child.id,
                result.conversationId,
                "hard_feeling",
            );

            expect(switched.storyline).toMatchObject({
                shape: "hard_feeling",
                takeaway: null,
                locked: false,
            });
        });

        it("refuses a switch on a locked Blueprint with the reason, and changes nothing", async () => {
            const child = await createChild();
            const result = await planned(child.id, GRANDAD, "loss_or_death");
            const before = await threadPlan(result.conversationId);

            for (const shape of ["adventure", "hard_feeling"] as const) {
                await expect(
                    switchTo(child.id, result.conversationId, shape),
                ).rejects.toMatchObject({
                    code: "BAD_REQUEST",
                    message: expect.stringMatching(/shape cannot be changed/),
                });
            }
            expect(await threadPlan(result.conversationId)).toEqual(before);
        });

        it("refuses a locked Situation at confirm even when the browser sends another Shape", async () => {
            const child = await createChild();
            const result = await planned(child.id, GRANDAD, "loss_or_death");

            await expect(
                h.caller.story.start({
                    childId: child.id,
                    kind: "short",
                    brief: STORY_BRIEF,
                    arc: result.arc,
                    conversationId: result.conversationId,
                    storyline: {
                        shape: "adventure",
                        premise: ADVENTURE_PREMISE,
                        takeaway: null,
                    },
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
            expect(await storiesOf(child.id)).toHaveLength(0);
        });

        it("falls back to the new Shape's plain arc when the contract rejects the recomposition", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");

            h.ai.stubText(
                COMPOSE_KEY,
                adventure({ beats: STORY_ARC.beats.slice(0, 2) }),
            );
            const rejected = await switchTo(
                child.id,
                result.conversationId,
                "adventure",
            );

            expect(rejected.blueprint.composed).toBe(false);
            expect(rejected.storyline).toMatchObject({
                shape: "adventure",
                takeaway: SHAPES.adventure.fallbackTakeaway,
            });
            expect(rejected.blueprint.arc.map((step) => step.line)).toEqual(
                fallbackArc("short", "adventure").map((beat) => beat.line),
            );

            // An answer naming another Shape is not what was asked for.
            h.ai.stubText(COMPOSE_KEY, challenge());
            const wrong = await switchTo(
                child.id,
                result.conversationId,
                "kindness",
            );
            expect(wrong.blueprint.composed).toBe(false);
            expect(wrong.storyline.shape).toBe("kindness");
            expect(wrong.blueprint.arc.map((step) => step.line)).toEqual(
                fallbackArc("short", "kindness").map((beat) => beat.line),
            );
        });

        it("draws, speaks and charges nothing", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            h.reset();
            const before = await balance(h.db, h.userId);

            h.ai.stubText(COMPOSE_KEY, adventure());
            await switchTo(child.id, result.conversationId, "adventure");

            expect(h.ai.imageCalls).toHaveLength(0);
            expect(h.ai.speechCalls).toHaveLength(0);
            expect(await storiesOf(child.id)).toHaveLength(0);
            expect(await balance(h.db, h.userId)).toBe(before);
        });

        it("refuses a switch once the plan is a Story", async () => {
            const child = await createChild();
            const result = await planned(child.id, MATHS_DAY, "school");
            await h.caller.story.start({
                childId: child.id,
                kind: "short",
                brief: STORY_BRIEF,
                arc: result.arc,
                conversationId: result.conversationId,
                storyline: result.storyline,
            });
            await expect(
                switchTo(child.id, result.conversationId, "adventure"),
            ).rejects.toMatchObject({ code: "CONFLICT" });
        });
    });
});
