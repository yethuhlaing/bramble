import {
    page,
    scenario,
    skeletonVersion,
    story,
    type StoryStatus,
} from "@bramble/db/schema/story";
import { asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

import type { Skeleton } from "@bramble/story";

/**
 * S9: single-Page illustration retry. One test per acceptance criterion, at
 * the seam a Guardian uses: `story.retryPageIllustration` through the tRPC
 * caller, observed on the Page rows, the storage keys and the Story row.
 */

const bands = (guidance: string) =>
    Object.fromEntries(
        ["2-4", "5-7", "8-10"].map((band) => [band, [{ id: "v1", guidance }]]),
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
            variants: bands(
                "{{childName}} breathes deeply. {{slot:narration}}",
            ),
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
    worldDetails: {},
} as const;

describe("single-Page illustration retry (S9)", () => {
    let h: AuthedHarness;
    let scenarioId: string;

    const services = () => ({
        db: h.db,
        ai: h.context.ai,
        cache: h.context.cache,
        storage: h.context.storage,
    });

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: {
                "story/generate": (payload, step) =>
                    runGenerateStory(services(), payload, step, 2),
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);

        scenarioId = crypto.randomUUID();
        await h.db.insert(scenario).values({
            id: scenarioId,
            slug: `retry-school-${scenarioId}`,
            category: "life_change",
            title: "A new school",
            blurb: "Starting somewhere new",
            ageBands: ["2-4", "5-7", "8-10"],
            intakeQuestions: INTAKE_QUESTIONS,
            liveAt: new Date(),
        });
        await h.db.insert(skeletonVersion).values({
            id: crypto.randomUUID(),
            scenarioId,
            kind: "short",
            version: 1,
            content: SKELETON,
            status: "live",
        });
    });

    afterEach(() => h.reset());

    const ALLOW = { allowed: true, reason: null };
    const WORRY = "the first day at a new school";
    const TITLE = "Ayla and the Brand-New School";

    function stubSafeGeneration() {
        h.ai.stubText(WORRY, ALLOW);
        h.ai.stubText("the title and the dedication", {
            title: TITLE,
            dedication: "For Ayla.",
        });
        h.ai.stubText(TITLE, ALLOW);
        h.ai.stubText("Parent Letter", {
            whatItDoes: "This Story helps Ayla rehearse a big change safely.",
            howToUse: "Read it together at bedtime.",
            promptOne: "What was Ayla most worried about?",
            promptTwo: "What helped Ayla feel braver?",
            promptThree: "What would you pack for your own first day?",
        });
        h.ai.stubText("This Story helps", ALLOW);
        const narrations: Array<[string, string]> = [
            ["wakes up. {{slot:", "SAFE-PAGE-OPENING"],
            [`worries about ${WORRY}. {{slot:`, "SAFE-PAGE-WORRY"],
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

    /** A generated Story in ready_for_review, with every Page illustrated. */
    async function readyStoryFixture() {
        const child = await h.caller.child.create(PROFILE);
        await h.caller.characterSheet.generate({ childId: child.id });
        const draft = await h.caller.story.start({
            childId: child.id,
            scenarioId,
            kind: "short",
            intakeAnswers: { worry: WORRY },
        });
        stubSafeGeneration();
        await h.caller.story.generate({ childId: child.id, storyId: draft.id });
        const after = await h.caller.story.get({
            childId: child.id,
            storyId: draft.id,
        });
        expect(after.status).toBe("ready_for_review");
        return { child, storyId: draft.id };
    }

    async function pageRows(storyId: string) {
        return h.db
            .select()
            .from(page)
            .where(eq(page.storyId, storyId))
            .orderBy(asc(page.pageNumber));
    }

    it("regenerates one Page's image and leaves every other Page untouched, including edited text", async () => {
        const { child, storyId } = await readyStoryFixture();
        const before = await pageRows(storyId);

        // A Guardian-edited Page elsewhere in the Book must survive intact.
        const editedText = "Ayla grins at the gate. SAFE-PAGE-WORRY";
        await h.db
            .update(page)
            .set({ text: editedText })
            .where(eq(page.id, before[1]!.id));

        await h.caller.story.retryPageIllustration({
            childId: child.id,
            storyId,
            pageNumber: 4,
        });

        const after = await pageRows(storyId);
        expect(after[3]?.artKey).not.toBe(before[3]?.artKey);
        for (const i of [0, 1, 2, 4, 5]) {
            expect(after[i]?.artKey).toBe(before[i]?.artKey);
        }
        expect(after[1]?.text).toBe(editedText);
        for (const i of [0, 2, 3, 4, 5]) {
            expect(after[i]?.text).toBe(before[i]?.text);
        }
    });

    it("writes the new image under a new storage key without overwriting the old one", async () => {
        const { child, storyId } = await readyStoryFixture();
        const [before] = (await pageRows(storyId)).filter(
            (r) => r.pageNumber === 2,
        );
        const oldKey = before?.artKey;
        expect(oldKey).toBeTruthy();

        const result = await h.caller.story.retryPageIllustration({
            childId: child.id,
            storyId,
            pageNumber: 2,
        });

        expect(result.artKey).not.toBe(oldKey);
        const keys = h.storage.keys("private");
        expect(keys).toContain(result.artKey);
        expect(keys).toContain(oldKey);
    });

    it("counts every retry on the Story", async () => {
        const { child, storyId } = await readyStoryFixture();

        await h.caller.story.retryPageIllustration({
            childId: child.id,
            storyId,
            pageNumber: 1,
        });
        await h.caller.story.retryPageIllustration({
            childId: child.id,
            storyId,
            pageNumber: 3,
        });

        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId))
            .limit(1);
        expect(row?.illustrationRetryCount).toBe(2);
    });

    it("refuses once the Story has left ready_for_review (finalised into a Book, or any other state)", async () => {
        const { child, storyId } = await readyStoryFixture();

        // S10 will add post-review statuses; the gate must deny anything it
        // does not know, not just today's enum.
        await h.db
            .update(story)
            .set({ status: "finalized" as StoryStatus })
            .where(eq(story.id, storyId));

        await expect(
            h.caller.story.retryPageIllustration({
                childId: child.id,
                storyId,
                pageNumber: 1,
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });

        // And nothing was counted or regenerated by the refused call.
        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId))
            .limit(1);
        expect(row?.illustrationRetryCount).toBe(0);
    });
});
