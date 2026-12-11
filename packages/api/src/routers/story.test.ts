import { generationEvent } from "@bramble/db/schema/generation";
import { ARC_BEAT_COUNTS, type ComposedArc } from "@bramble/story";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import { seedConversation } from "../testing/story-fixture";

/**
 * S4: the generation engine end to end through the one seam, the tRPC caller.
 * One test per acceptance criterion. The pure half (the deterministic plan,
 * the Arc, the Brief) is specified in `packages/story/src/*.test.ts`; here we
 * assert what a Guardian observes.
 *
 * Under ADR 0009 a Story is generated from the Arc an agent composed and the
 * Guardian confirmed, not from a Scenario's authored Skeleton. So a page has
 * no fixed text at all: its plan line is the whole of what it is written
 * from, and what comes back from the model *is* the page. The fixture below
 * is therefore an Arc rather than a Skeleton, and every narration stub is
 * keyed on the plan line whose page it writes.
 */

const WORRY = "the first day at a new school";

/**
 * What the Guardian actually said. Deliberately a phrase that appears
 * nowhere else in this file: the fake model matches a stub by prompt
 * substring and keeps the first one registered, and a composed page's prompt
 * now carries the Brief and the *whole* plan — so a key that also occurs in
 * the Brief or in any line would shadow every page in the book.
 */
const SITUATION = "She keeps saying she does not want to go.";

/**
 * The confirmed plan, as `story.plan` would have returned it. Six pages,
 * because a Short Story is a complete six-page arc (ADR 0004).
 *
 * Each line is distinctive, because the fake model is keyed on prompt
 * fragments and a page's prompt contains its own line. The working title is
 * distinct from the generated title (S6) for the same reason: it is in every
 * page's prompt, and the generated one is a stub key.
 */
const ARC: ComposedArc = {
    title: "The Last Ordinary Morning",
    beats: [
        {
            id: "opening",
            label: "Ordinary world",
            line: "Ayla wakes up in the bed she knows, on the last ordinary morning.",
        },
        {
            id: "worry",
            label: "The worry",
            line: `Ayla worries about ${WORRY}, and the worry sits in her tummy.`,
        },
        {
            id: "comfort",
            label: "Someone notices",
            line: "Someone sits with Ayla and does not hurry her out of it.",
        },
        {
            id: "try",
            label: "The try",
            line: "Ayla tries the small possible thing: packing her own bag.",
        },
        {
            id: "succeed",
            label: "It holds",
            line: "Ayla manages it, and the day does not fall apart.",
        },
        {
            id: "close",
            label: "A new ordinary",
            line: "Ayla sleeps, in a world that has a new school in it now.",
        },
    ],
};

/** What the Conversation gathered, as `story.converse` would have left it. */
const BRIEF = {
    summary: `Ayla is starting a new school and is worried about ${WORRY}.`,
    notes: [{ label: "What worries her", value: WORRY }],
};

/**
 * The retry budget in generateStory, and the marker its retry prompt carries.
 * Duplicated deliberately: a test that reads the production constant cannot
 * notice it changing.
 */
const READING_LEVEL_ATTEMPTS = 3;
const RETRY_KEY = "previous attempt broke the reading level";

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
} as const;

describe("story router (S4 generation engine)", () => {
    let h: AuthedHarness;

    async function createChild(worldDetails = {}) {
        const view = await h.caller.child.create({
            ...PROFILE,
            worldDetails,
        });
        // S8: generation now also illustrates, which needs the Character
        // Sheet of the Story's pinned Profile Version to exist.
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    async function startStory(childId: string, situation = SITUATION) {
        return h.caller.story.start({
            childId,
            kind: "short",
            brief: BRIEF,
            arc: ARC,
            // The Situation is the thread's Guardian lines now, so a Story
            // that records one is a Story that came out of a conversation.
            conversationId: await seedConversation(h.db, childId, {
                said: situation,
                brief: BRIEF,
            }),
        });
    }

    const ALLOW = { allowed: true, reason: null };

    // S6 back matter: controlled outputs so the gate stubs can key on them.
    // The title is the Blueprint's, confirmed by the Guardian; only the
    // dedication (and the Cover's Scene Note) is written here.
    const TITLE = ARC.title;
    const DEDICATION = "For Ayla, who is braver than she knows.";
    const DEDICATION_KEY = "one warm sentence to the child";
    const PARENT_LETTER_KEY = "Parent Letter";
    const PARENT_LETTER = {
        whatItDoes:
            'This Story helps Ayla (pronounced "AY-lah") rehearse a big change in a safe place.',
        howToUse: "Read it together at bedtime and pause where she pauses.",
        promptOne: "What do you think Ayla was most worried about?",
        promptTwo: "What helped Ayla feel braver?",
        promptThree: "What would you pack for your own first day?",
    };

    /**
     * What each page comes back as. A composed page has no authored text, so
     * this is the page — which is also why every one of them names Ayla:
     * nothing else puts her in it.
     */
    const PAGES: Array<[string, string]> = [
        ["opening", "Ayla wakes up. The room is still."],
        ["worry", "Ayla worries about school. Her tummy is tight."],
        ["comfort", "Someone sits with Ayla. Nobody hurries her."],
        ["try", "Ayla packs her bag. She does it herself."],
        ["succeed", "Ayla manages it. The day holds."],
        ["close", "Ayla sleeps. The new school waits."],
    ];

    /** The plan line for one Beat, for asserting on prompts. */
    const lineOf = (beatId: string) =>
        ARC.beats.find((beat) => beat.id === beatId)!.line;

    /**
     * How a stub picks out one page's prompt.
     *
     * Not by its plan line: a composed page's prompt carries the *whole*
     * plan, so every line appears in every page's prompt and a line would
     * match the wrong page. The page number is the only thing in there that
     * is unique to the page being written.
     */
    const promptFor = (beatId: string) =>
        `This is page ${ARC.beats.findIndex((beat) => beat.id === beatId) + 1} of ${
            ARC.beats.length
        }`;

    /** The narration a given page comes back with. */
    const pageOf = (beatId: string) => PAGES.find(([id]) => id === beatId)![1];

    /**
     * The fake's `text.guard` verdicts are arbitrary unless stubbed (S14), so
     * every test that generates stubs one allow per moderation call: the
     * Situation for the pre-gate, then a controlled page per Beat and an
     * allow for the moderation of each one, and (S6) the title/dedication
     * and Parent Letter calls with their moderations.
     */
    function stubSafeGeneration(situation = SITUATION) {
        h.ai.stubText(situation, ALLOW);
        h.ai.stubText(DEDICATION_KEY, { dedication: DEDICATION });
        h.ai.stubText(DEDICATION, ALLOW);
        h.ai.stubText(PARENT_LETTER_KEY, PARENT_LETTER);
        h.ai.stubText("This Story helps", ALLOW);
        for (const [beatId, text] of PAGES) {
            h.ai.stubText(promptFor(beatId), { narration: text });
            h.ai.stubText(text, ALLOW);
        }
    }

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

    it("makes a Short Story a complete six-page arc, however short the plan (ADR 0004)", async () => {
        // The Arc crosses a browser, so it is re-made rather than trusted.
        // A short one is filled out from the plain arc rather than refused:
        // a Guardian who gets this far should get a book, not an error.
        const child = await createChild();
        const story = await h.caller.story.start({
            childId: child.id,
            kind: "short",
            brief: BRIEF,
            arc: { title: "Too short", beats: ARC.beats.slice(0, 2) },
        });
        expect(story.blueprint?.arc).toHaveLength(ARC_BEAT_COUNTS.short);
        expect(
            story.blueprint?.arc.slice(0, 2).map((step) => step.beatId),
        ).toEqual(["opening", "worry"]);
        expect(story.blueprint?.arc.every((step) => step.line.length > 0)).toBe(
            true,
        );
    });

    it("refuses to start a Story before the Character Sheet exists (S8)", async () => {
        // Without it there is nothing to draw the Hero from, and the job
        // would only discover that after the whole text pass was paid for.
        const bare = await h.caller.child.create({
            ...PROFILE,
            worldDetails: {},
        });
        await expect(startStory(bare.id)).rejects.toMatchObject({
            code: "PRECONDITION_FAILED",
        });
        await h.caller.characterSheet.generate({ childId: bare.id });
        await expect(startStory(bare.id)).resolves.toMatchObject({
            status: "draft",
        });
    });

    it("freezes the confirmed plan on the Story and pins no Skeleton (ADR 0009)", async () => {
        const child = await createChild();
        const story = await startStory(child.id);

        // There is no authored Skeleton behind a composed Story: the Arc the
        // Guardian confirmed is the pinned input, and it lives here.
        expect(story.skeletonVersionId).toBeNull();
        expect(story.scenarioId).toBeNull();
        expect(story.brief).toMatchObject({ summary: BRIEF.summary });
        expect(story.blueprint?.title).toBe(ARC.title);
        expect(story.blueprint?.arc.map((step) => step.beatId)).toEqual(
            ARC.beats.map((beat) => beat.id),
        );
    });

    it("generates one Page per Beat and lands in ready_for_review", async () => {
        const child = await createChild({
            pets: [{ name: "Biscuit", species: "dog" }],
        });
        const story = await startStory(child.id);
        expect(story.status).toBe("draft");
        expect(story.profileVersionId).toBe(child.profileVersionId);

        stubSafeGeneration();
        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });

        const after = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        expect(after.status).toBe("ready_for_review");
        expect(after.pages).toHaveLength(ARC_BEAT_COUNTS.short);
        expect(after.pages.map((p) => p.pageNumber)).toEqual([
            1, 2, 3, 4, 5, 6,
        ]);
        // A composed page is written whole, so what is stored is what the
        // model wrote — with no template syntax left in it to be rendered.
        for (const page of after.pages) {
            expect(page.text).toContain("Ayla");
            expect(page.text).not.toMatch(/\{\{/);
        }
        expect(after.pages.find((p) => p.beatId === "worry")?.text).toBe(
            pageOf("worry"),
        );
        // Every page's prompt carries its own plan line, and the whole plan
        // besides, so page four follows page three rather than restarting.
        const openingPrompt = h.ai.textCalls.find((call) =>
            call.prompt.includes(lineOf("opening")),
        )?.prompt;
        expect(openingPrompt).toContain("This is page 1 of 6");
        expect(openingPrompt).toContain(lineOf("close"));
        // The Child reaches a composed page through its prompt: a composed
        // Beat declares no variables for the engine to interpolate.
        expect(openingPrompt).toContain("Ayla");
        expect(openingPrompt).toContain("Biscuit");

        const listed = await h.caller.story.listForChild({
            childId: child.id,
        });
        expect(listed.map((s) => s.id)).toContain(story.id);

        // S15: one audit row per Story generation (S8 adds its own rows per
        // illustration and for the Cover, asserted in its test file).
        const audited = await h.db
            .select()
            .from(generationEvent)
            .where(
                and(
                    eq(generationEvent.childId, child.id),
                    eq(generationEvent.kind, "story"),
                ),
            );
        expect(audited).toHaveLength(1);
        expect(audited[0]).toMatchObject({
            kind: "story",
            outcome: "succeeded",
        });
    });

    it("never names a World Detail the Child does not have", async () => {
        const child = await createChild({});
        const story = await startStory(child.id);
        stubSafeGeneration();
        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });
        const after = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        for (const page of after.pages) {
            expect(page.text).not.toMatch(/Biscuit|petName|undefined/);
        }
        // Absence is real absence: a detail that was not declared is not in
        // the prompt either, so there is nothing for the model to reach for.
        const prompt = h.ai.textCalls.find((call) =>
            call.prompt.includes(lineOf("comfort")),
        )?.prompt;
        expect(prompt).not.toMatch(/petName|Biscuit/);
    });

    it("stays pinned to the Profile Version current at start: a later edit does not alter the Story", async () => {
        const child = await createChild();
        const story = await startStory(child.id);
        await h.caller.child.update({ childId: child.id, name: "Zeynep" });
        stubSafeGeneration();
        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });
        const after = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        expect(after.profileVersionId).toBe(child.profileVersionId);
        for (const page of after.pages) {
            expect(page.text).toContain("Ayla");
            expect(page.text).not.toContain("Zeynep");
        }
    });

    it("leaves a failed generation in failed with a clear failure surfaced", async () => {
        const child = await createChild();
        const story = await startStory(child.id);
        stubSafeGeneration();
        h.ai.failNext(promptFor("worry"), "server_error", "model unavailable");

        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });

        const after = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        expect(after.status).toBe("failed");
        expect(after.failureReason).toBeTruthy();
        const progress = await h.cache.readProgress(story.id);
        expect(progress?.state).toBe("failed");
        expect(progress?.terminal).toBe(true);
    });

    it("publishes progress per Page so generation never appears stalled", async () => {
        const child = await createChild();
        const story = await startStory(child.id);
        stubSafeGeneration();
        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });
        const events = await h.cache.readProgressSince(story.id, null);
        const working = events.filter((e) => e.state === "working");
        expect(working.length).toBeGreaterThanOrEqual(ARC_BEAT_COUNTS.short);
        const last = events.at(-1);
        expect(last?.terminal).toBe(true);
        expect(last?.ratio).toBe(1);
    });

    it("runs the S14 safety gates in the generation flow", async () => {
        // Pre-gate: a crisis Situation halts with zero model calls, refused.
        const child = await createChild();
        const crisisStory = await startStory(
            child.id,
            "he said he wants to hurt himself",
        );
        await h.caller.story.generate({
            childId: child.id,
            storyId: crisisStory.id,
        });
        const afterCrisis = await h.caller.story.get({
            childId: child.id,
            storyId: crisisStory.id,
        });
        expect(afterCrisis.status).toBe("failed");
        expect(afterCrisis.failureReason).toContain("crisis");
        expect(h.ai.textCalls).toHaveLength(0);
        const [crisisEvent] = await h.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.childId, child.id));
        expect(crisisEvent).toMatchObject({
            kind: "story",
            outcome: "refused",
        });

        // Post-gate: a Sensitivities blocklist hit is discarded, not shown.
        const guarded = await h.caller.child.create({
            ...PROFILE,
            worldDetails: {},
            sensitivities: {
                topicsToAvoid: [],
                wordsToAvoid: ["wakes"],
                knownTriggers: [],
            },
        });
        // S8: a Story cannot start without the Character Sheet of its
        // pinned Profile Version.
        await h.caller.characterSheet.generate({ childId: guarded.id });
        const blockedStory = await startStory(guarded.id);
        stubSafeGeneration();
        await h.caller.story.generate({
            childId: guarded.id,
            storyId: blockedStory.id,
        });
        const afterBlocked = await h.caller.story.get({
            childId: guarded.id,
            storyId: blockedStory.id,
        });
        expect(afterBlocked.status).toBe("failed");
        expect(afterBlocked.failureReason).toContain("sensitivity_blocklist");
        expect(afterBlocked.failureCode).toBe("refused");
        expect(
            afterBlocked.pages.find((p) => p.beatId === "opening"),
        ).toBeUndefined();

        // A refusal is the one failure that does not carry on: the same
        // Story put to the same gate gets the same answer.
        await expect(
            h.caller.story.generate({
                childId: guarded.id,
                storyId: blockedStory.id,
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("keeps the Pages it managed and finishes the rest when asked again (S4)", async () => {
        const child = await createChild();
        const story = await startStory(child.id);
        stubSafeGeneration();
        // The last Beat will not meet the Reading Level, however often asked.
        const tooLong =
            "Ayla thinks about all of the things she will see when she gets there";
        h.ai.stubText(
            promptFor("close"),
            { narration: tooLong },
            { times: READING_LEVEL_ATTEMPTS },
        );

        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });

        const stopped = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        expect(stopped.status).toBe("failed");
        // Not "refused": a Reading Level miss is safe to show, a gate is not.
        expect(stopped.failureCode).toBe("reading_level");
        // What was written survives the failure.
        expect(stopped.pages.find((p) => p.beatId === "opening")).toBeDefined();
        expect(stopped.pages.find((p) => p.beatId === "close")).toBeUndefined();

        // Asking again carries on from there rather than starting over.
        const before = h.ai.textCalls.length;
        // The pre-gate runs again on the resumed Story, as it must.
        h.ai.stubText(SITUATION, ALLOW);
        h.ai.stubText(promptFor("close"), { narration: "Ayla sleeps well." });
        h.ai.stubText("Ayla sleeps well.", ALLOW);

        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });

        const finished = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        expect(finished.status).toBe("ready_for_review");
        expect(finished.pages).toHaveLength(ARC_BEAT_COUNTS.short);

        const resumePrompts = h.ai.textCalls
            .slice(before)
            .map((call) => call.prompt);
        // The missing Page was written; the kept ones were not paid for twice.
        // A composed page's prompt holds the whole plan, so "was this page
        // written" is the page's own line *and* its page number together.
        expect(
            resumePrompts.some((p) => p.includes("This is page 6 of 6")),
        ).toBe(true);
        expect(
            resumePrompts.some((p) => p.includes("This is page 1 of 6")),
        ).toBe(false);
        expect(finished.pages.find((p) => p.beatId === "opening")?.text).toBe(
            stopped.pages.find((p) => p.beatId === "opening")?.text,
        );
    });

    it("regenerates a Page that violates the Reading Level instead of losing the Story (S5)", async () => {
        const child = await createChild(); // early_reader: max 12 words/sentence
        const story = await startStory(child.id);
        stubSafeGeneration();
        // The first draft of the opening breaks the cap; the second obeys.
        const tooLong =
            "She thinks about all of the things she will see when she gets there";
        h.ai.stubText(promptFor("opening"), { narration: tooLong });
        h.ai.stubText(RETRY_KEY, { narration: "She is ready." });
        h.ai.stubText("She is ready.", ALLOW);

        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });

        const after = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        expect(after.status).toBe("ready_for_review");
        const opening = after.pages.find((p) => p.beatId === "opening");
        expect(opening?.text).toContain("She is ready.");
        expect(opening?.text).not.toContain(tooLong);
        // The retry names the rule that was broken, so the model is told what
        // to fix rather than asked again and hoped at.
        const retryPrompt = h.ai.textCalls.find((call) =>
            call.prompt.includes(RETRY_KEY),
        )?.prompt;
        expect(retryPrompt).toContain(tooLong);
        expect(retryPrompt).toContain("early_reader");
    });

    it("fails loudly when a Page cannot meet the Reading Level, measured on the output (S5)", async () => {
        const child = await createChild(); // early_reader: max 12 words/sentence
        const story = await startStory(child.id);
        stubSafeGeneration();
        // Every attempt comes back over the cap, so the budget runs out.
        const tooLong =
            "She thinks about all of the things she will see when she gets there";
        h.ai.stubText(
            promptFor("opening"),
            { narration: tooLong },
            { times: READING_LEVEL_ATTEMPTS },
        );

        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });

        const after = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        expect(after.status).toBe("failed");
        expect(after.failureReason).toMatch(/reading level/i);
        expect(after.failureReason).toMatch(/early_reader/);
        // The violating Page never ships.
        expect(after.pages.find((p) => p.beatId === "opening")).toBeUndefined();
        // Bounded: the budget is spent, not looped on.
        expect(
            h.ai.textCalls.filter((call) => call.prompt.includes(RETRY_KEY)),
        ).toHaveLength(READING_LEVEL_ATTEMPTS - 1);
    });

    // S6: title, dedication and Parent Letter.

    async function generateStoryForChild(childId: string) {
        const story = await startStory(childId);
        stubSafeGeneration();
        await h.caller.story.generate({ childId, storyId: story.id });
        return h.caller.story.get({ childId, storyId: story.id });
    }

    it("generates a title and a dedication without the Guardian writing them (S6)", async () => {
        const child = await createChild();
        const after = await generateStoryForChild(child.id);
        expect(after.status).toBe("ready_for_review");
        expect(after.title).toBe(TITLE);
        expect(after.dedication).toBe(DEDICATION);
    });

    it("title, dedication and Parent Letter are editable and the edits survive other Pages changing (S6)", async () => {
        const child = await createChild();
        const after = await generateStoryForChild(child.id);

        const edited = await h.caller.story.updateTitleDedication({
            childId: child.id,
            storyId: after.id,
            title: "A Title the Guardian Chose",
            dedication: "For the bravest kid we know",
        });
        expect(edited.title).toBe("A Title the Guardian Chose");

        const letter = {
            whatItDoes: "An edited explanation.",
            howToUse: "Read it twice.",
            conversationPrompts: [
                "Edited prompt one?",
                "Edited prompt two?",
                "Edited prompt three?",
            ],
        };
        await h.caller.story.updateParentLetter({
            childId: child.id,
            storyId: after.id,
            parentLetter: letter,
        });

        const refetched = await h.caller.story.get({
            childId: child.id,
            storyId: after.id,
        });
        expect(refetched.title).toBe("A Title the Guardian Chose");
        expect(refetched.dedication).toBe("For the bravest kid we know");
        expect(refetched.parentLetter).toEqual(letter);
        // Pages were not touched by the edits: regenerating a different Page
        // (S10) rewrites `page` rows, never these Story columns.
        expect(refetched.pages).toHaveLength(after.pages.length);
        expect(refetched.pages.map((p) => p.text)).toEqual(
            after.pages.map((p) => p.text),
        );
    });

    it("the Parent Letter is present and carries exactly three conversation prompts (S6)", async () => {
        const child = await createChild();
        const after = await generateStoryForChild(child.id);
        expect(after.parentLetter).toMatchObject({
            whatItDoes: expect.any(String),
            howToUse: expect.any(String),
        });
        expect(after.parentLetter?.conversationPrompts).toHaveLength(3);

        // The invariant holds for edits too: not-three prompts is rejected.
        await expect(
            h.caller.story.updateParentLetter({
                childId: child.id,
                storyId: after.id,
                parentLetter: {
                    whatItDoes: "x",
                    howToUse: "y",
                    conversationPrompts: ["only", "two"],
                },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("the Parent Letter uses the Child's name pronunciation where it names them (S6)", async () => {
        const child = await h.caller.child.create({
            ...PROFILE,
            namePronunciation: "AY-lah",
            worldDetails: {},
        });
        // S8: a Story cannot start without the Character Sheet of its
        // pinned Profile Version.
        await h.caller.characterSheet.generate({ childId: child.id });
        const after = await generateStoryForChild(child.id);
        const letterCall = h.ai.textCalls.find((call) =>
            call.prompt.includes(PARENT_LETTER_KEY),
        );
        expect(letterCall?.prompt).toContain('pronounced "AY-lah"');
        expect(JSON.stringify(after.parentLetter)).toContain("AY-lah");
    });

    it("runs the post-generation gate on the title, dedication and Parent Letter (S6)", async () => {
        const guarded = await h.caller.child.create({
            ...PROFILE,
            worldDetails: {},
            sensitivities: {
                topicsToAvoid: [],
                wordsToAvoid: ["brand-new"],
                knownTriggers: [],
            },
        });
        // S8: a Story cannot start without the Character Sheet of its
        // pinned Profile Version.
        await h.caller.characterSheet.generate({ childId: guarded.id });
        const story = await startStory(guarded.id);
        stubSafeGeneration();
        // Same key, registered after: the fake keeps one stub per key, so
        // this replaces the safe dedication with one the blocklist catches.
        h.ai.stubText(DEDICATION_KEY, {
            dedication: "For Ayla and her brand-new school.",
        });
        await h.caller.story.generate({
            childId: guarded.id,
            storyId: story.id,
        });
        const after = await h.caller.story.get({
            childId: guarded.id,
            storyId: story.id,
        });
        // The stubbed dedication contains "brand-new": the gate discards it
        // and the generation is a recorded failure, never a surfaced title.
        expect(after.status).toBe("failed");
        expect(after.failureReason).toContain("sensitivity_blocklist");
        expect(after.title).toBeNull();
        expect(after.parentLetter).toBeNull();
    });
});
