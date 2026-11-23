import { generationEvent } from "@bramble/db/schema/generation";
import { scenario, skeletonVersion } from "@bramble/db/schema/story";
import type { Skeleton } from "@bramble/story";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * S4: the skeleton engine end to end through the one seam, the tRPC caller.
 * One test per acceptance criterion. The pure half (deterministic plan,
 * variable interpolation, dangling references) is specified in
 * packages/story/src/engine.test.ts; here we assert what a Guardian observes.
 */

const bands = (guidance: string, id = "v1") =>
    Object.fromEntries(
        ["2-4", "5-7", "8-10"].map((band) => [band, [{ id, guidance }]]),
    ) as Skeleton["beats"][number]["variants"];

const SKELETON: Skeleton = {
    kind: "short",
    beats: [
        {
            id: "opening",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} wakes up. {{slot:narration}}"),
        },
        {
            id: "worry",
            requiredVariables: ["childName", "worry"],
            variants: bands(
                "{{childName}} worries about {{worry}}. {{slot:narration}}",
            ),
        },
        {
            id: "comfort",
            requiredVariables: ["childName"],
            variants: Object.fromEntries(
                ["2-4", "5-7", "8-10"].map((band) => [
                    band,
                    [
                        {
                            id: "with-pet",
                            guidance:
                                "{{childName}} hugs {{petName}}. {{slot:narration}}",
                        },
                        {
                            id: "alone",
                            guidance:
                                "{{childName}} breathes deeply. {{slot:narration}}",
                        },
                    ],
                ]),
            ) as Skeleton["beats"][number]["variants"],
        },
        {
            id: "try",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} tries. {{slot:narration}}"),
        },
        {
            id: "succeed",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} manages it. {{slot:narration}}"),
        },
        {
            id: "close",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} sleeps. {{slot:narration}}"),
        },
    ],
};

const INTAKE_QUESTIONS = [
    { key: "worry", label: "What is the worry?", type: "text", required: true },
    {
        key: "firstDay",
        label: "When is the first day?",
        type: "date",
        required: false,
    },
    {
        key: "excited",
        label: "Is there any excitement too?",
        type: "boolean",
        required: false,
    },
];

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

describe("story router (S4 skeleton engine)", () => {
    let h: AuthedHarness;
    let scenarioId: string;

    async function createScenarioFixture() {
        const id = crypto.randomUUID();
        await h.db.insert(scenario).values({
            id,
            slug: `new-school-${id}`,
            category: "life_change",
            title: "A new school",
            blurb: "Starting somewhere new",
            ageBands: ["2-4", "5-7", "8-10"],
            intakeQuestions: INTAKE_QUESTIONS,
            liveAt: new Date(),
        });
        await h.db.insert(skeletonVersion).values({
            id: crypto.randomUUID(),
            scenarioId: id,
            kind: "short",
            version: 1,
            content: SKELETON,
            status: "live",
        });
        return id;
    }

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

    async function startStory(childId: string) {
        return h.caller.story.start({
            childId,
            scenarioId,
            kind: "short",
            intakeAnswers: { worry: "the first day at a new school" },
        });
    }

    const ALLOW = { allowed: true, reason: null };

    // S6 back matter: controlled outputs so the gate stubs can key on them.
    const TITLE = "Ayla and the Brand-New School";
    const DEDICATION = "For Ayla, who is braver than she knows.";
    const TITLE_DEDICATION_KEY = "the title and the dedication";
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
     * The fake's `text.guard` verdicts are arbitrary unless stubbed (S14), so
     * every test that generates stubs one allow per moderation call: the
     * Intake text for the pre-gate, then a controlled narration per Page and
     * an allow for the moderation of each rendered Page text, and (S6) the
     * title/dedication and Parent Letter calls with their moderations.
     */
    function stubSafeGeneration(worry = "the first day at a new school") {
        h.ai.stubText(worry, ALLOW);
        h.ai.stubText(TITLE_DEDICATION_KEY, {
            title: TITLE,
            dedication: DEDICATION,
        });
        h.ai.stubText(TITLE, ALLOW);
        h.ai.stubText(PARENT_LETTER_KEY, PARENT_LETTER);
        h.ai.stubText("This Story helps", ALLOW);
        const narrations: Array<[string, string]> = [
            ["wakes up. {{slot:", "SAFE-PAGE-OPENING"],
            [`worries about ${worry}. {{slot:`, "SAFE-PAGE-WORRY"],
            ["hugs Biscuit. {{slot:", "SAFE-PAGE-COMFORT-PET"],
            ["breathes deeply. {{slot:", "SAFE-PAGE-COMFORT"],
            ["tries. {{slot:", "SAFE-PAGE-TRY"],
            ["manages it. {{slot:", "SAFE-PAGE-SUCCEED"],
            ["sleeps. {{slot:", "SAFE-PAGE-CLOSE"],
        ];
        for (const [fragment, narration] of narrations) {
            h.ai.stubText(fragment, { narration });
            h.ai.stubText(narration, ALLOW);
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
        scenarioId = await createScenarioFixture();
    });

    it("start validates Intake answers against the Scenario's questions (S3)", async () => {
        const child = await createChild();
        await expect(
            h.caller.story.start({
                childId: child.id,
                scenarioId,
                kind: "short",
                intakeAnswers: { worry: "" },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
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

    it("generates one Page per Beat and lands in ready_for_review", async () => {
        const child = await createChild({
            pets: [{ name: "Biscuit", species: "dog" }],
        });
        const story = await startStory(child.id);
        expect(story.status).toBe("draft");
        expect(story.skeletonVersionId).toBeTruthy();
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
        expect(after.pages).toHaveLength(SKELETON.beats.length);
        expect(after.pages.map((p) => p.pageNumber)).toEqual([
            1, 2, 3, 4, 5, 6,
        ]);
        // Declared variables are in the output; the pet Variant was chosen.
        for (const page of after.pages) {
            expect(page.text).toContain("Ayla");
            expect(page.text).not.toMatch(/\{\{/);
        }
        expect(after.pages.find((p) => p.beatId === "worry")?.text).toContain(
            "the first day at a new school",
        );
        expect(after.pages.find((p) => p.beatId === "comfort")?.text).toContain(
            "Biscuit",
        );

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
            skeletonVersionId: story.skeletonVersionId,
        });
    });

    it("produces no dangling reference when the optional World Detail is missing", async () => {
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
        const comfort = after.pages.find((p) => p.beatId === "comfort");
        expect(comfort?.variantId).toBe("alone");
        expect(comfort?.text).not.toMatch(/Biscuit|petName|undefined/);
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
        h.ai.failNext("worries about", "server_error", "model unavailable");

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
        expect(working.length).toBeGreaterThanOrEqual(SKELETON.beats.length);
        const last = events.at(-1);
        expect(last?.terminal).toBe(true);
        expect(last?.ratio).toBe(1);
    });

    it("allows an Intake answer change only before generation starts (S3)", async () => {
        const child = await createChild();
        const story = await startStory(child.id);
        const updated = await h.caller.story.updateIntakeAnswers({
            childId: child.id,
            storyId: story.id,
            intakeAnswers: { worry: "a different worry" },
        });
        expect(updated.intakeAnswers).toMatchObject({
            worry: "a different worry",
        });

        stubSafeGeneration("a different worry");
        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });
        await expect(
            h.caller.story.updateIntakeAnswers({
                childId: child.id,
                storyId: story.id,
                intakeAnswers: { worry: "too late" },
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("runs the S14 safety gates in the generation flow", async () => {
        // Pre-gate: a crisis Intake halts with zero model calls, refused.
        const child = await createChild();
        const crisisStory = await h.caller.story.start({
            childId: child.id,
            scenarioId,
            kind: "short",
            intakeAnswers: { worry: "he said he wants to hurt himself" },
        });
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
            "She thinks about all of the things she will see when she gets there";
        h.ai.stubText(
            "sleeps. {{slot:",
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
        h.ai.stubText("the first day at a new school", ALLOW);
        h.ai.stubText("sleeps. {{slot:", { narration: "She sleeps well." });
        h.ai.stubText("She sleeps well.", ALLOW);

        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });

        const finished = await h.caller.story.get({
            childId: child.id,
            storyId: story.id,
        });
        expect(finished.status).toBe("ready_for_review");
        expect(finished.pages).toHaveLength(SKELETON.beats.length);

        const resumePrompts = h.ai.textCalls
            .slice(before)
            .map((call) => call.prompt);
        // The missing Page was written; the kept ones were not paid for twice.
        expect(resumePrompts.some((p) => p.includes("sleeps. {{slot:"))).toBe(
            true,
        );
        expect(resumePrompts.some((p) => p.includes("wakes up. {{slot:"))).toBe(
            false,
        );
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
        h.ai.stubText("wakes up. {{slot:", { narration: tooLong });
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
            "wakes up. {{slot:",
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
        await h.caller.story.generate({
            childId: guarded.id,
            storyId: story.id,
        });
        const after = await h.caller.story.get({
            childId: guarded.id,
            storyId: story.id,
        });
        // The stubbed title contains "Brand-New": the gate discards it and the
        // generation is a recorded failure, never a surfaced title.
        expect(after.status).toBe("failed");
        expect(after.failureReason).toContain("sensitivity_blocklist");
        expect(after.title).toBeNull();
        expect(after.parentLetter).toBeNull();
    });
});
