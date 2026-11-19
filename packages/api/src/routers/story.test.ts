import { scenario, skeletonVersion } from "@cartoon/db/schema/story";
import type { Skeleton } from "@cartoon/story";
import { beforeAll, describe, expect, it } from "vitest";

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

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: {
                "story/generate": (payload, step) =>
                    runGenerateStory(
                        { db: h.db, ai: h.context.ai, cache: h.context.cache },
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

    it("generates one Page per Beat and lands in ready_for_review", async () => {
        const child = await createChild({
            pets: [{ name: "Biscuit", species: "dog" }],
        });
        const story = await startStory(child.id);
        expect(story.status).toBe("draft");
        expect(story.skeletonVersionId).toBeTruthy();
        expect(story.profileVersionId).toBe(child.profileVersionId);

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
        expect(
            after.pages.find((p) => p.beatId === "worry")?.text,
        ).toContain("the first day at a new school");
        expect(
            after.pages.find((p) => p.beatId === "comfort")?.text,
        ).toContain("Biscuit");

        const listed = await h.caller.story.listForChild({
            childId: child.id,
        });
        expect(listed.map((s) => s.id)).toContain(story.id);
    });

    it("produces no dangling reference when the optional World Detail is missing", async () => {
        const child = await createChild({});
        const story = await startStory(child.id);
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
        await h.caller.story.generate({
            childId: child.id,
            storyId: story.id,
        });
        const events = await h.cache.readProgressSince(story.id, null);
        const working = events.filter((e) => e.state === "working");
        expect(working.length).toBeGreaterThanOrEqual(
            SKELETON.beats.length,
        );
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
});
