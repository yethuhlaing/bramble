import { book } from "@bramble/db/schema/book";
import { scenario, skeletonVersion, story } from "@bramble/db/schema/story";
import type { Skeleton } from "@bramble/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * S10: preview, inline text edit, Page text regenerate with a retry budget,
 * and Finalise into an immutable Book (ADR 0002). One test per acceptance
 * criterion, at the one seam: the tRPC caller (the database is asserted on
 * directly for the Book's frozen content, per the harness contract).
 *
 * Art regeneration is S9's; here only the text half of "Page regenerate".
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

const WORRY = "the first day at a new school";
const ALLOW = { allowed: true, reason: null };

const TITLE = "Ayla and the New School";
const DEDICATION = "For Ayla, who is braver than she knows.";
const PARENT_LETTER = {
    whatItDoes: "This Story helps Ayla rehearse a big change in a safe place.",
    howToUse: "Read it together at bedtime and pause where she pauses.",
    promptOne: "What do you think Ayla was most worried about?",
    promptTwo: "What helped Ayla feel braver?",
    promptThree: "What would you pack for your own first day?",
};

describe("story preview, edit, regenerate and Finalise (S10)", () => {
    let h: AuthedHarness;
    let scenarioId: string;

    /** One allow per moderation call, as in story.test.ts (S14). */
    function stubSafeGeneration() {
        h.ai.stubText(WORRY, ALLOW);
        h.ai.stubText("the title and the dedication", {
            title: TITLE,
            dedication: DEDICATION,
        });
        h.ai.stubText(TITLE, ALLOW);
        h.ai.stubText("Parent Letter", PARENT_LETTER);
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

    /** Stubs are one-shot: re-arm the "worry" Page for one regeneration. */
    function stubWorryRegeneration(narration: string) {
        h.ai.stubText(`worries about ${WORRY}. {{slot:`, { narration });
        h.ai.stubText(narration, ALLOW);
    }

    async function createChild() {
        const view = await h.caller.child.create({ ...PROFILE });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    async function startStory(childId: string) {
        return h.caller.story.start({
            childId,
            scenarioId,
            kind: "short",
            intakeAnswers: { worry: WORRY },
        });
    }

    async function readyStory(childId: string) {
        const started = await startStory(childId);
        stubSafeGeneration();
        await h.caller.story.generate({ childId, storyId: started.id });
        const after = await h.caller.story.get({
            childId,
            storyId: started.id,
        });
        expect(after.status).toBe("ready_for_review");
        return after;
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

        scenarioId = crypto.randomUUID();
        await h.db.insert(scenario).values({
            id: scenarioId,
            slug: `new-school-${scenarioId}`,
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

    it("only a previewed Story can be finalised: nothing reaches a Child before the Guardian has reviewed it", async () => {
        const child = await createChild();
        const draft = await startStory(child.id);
        // A Book only ever comes from an explicit Finalise of a Story the
        // Guardian can preview (ready_for_review); a draft has no Book path.
        await expect(
            h.caller.story.finalise({ childId: child.id, storyId: draft.id }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        const books = await h.db
            .select()
            .from(book)
            .where(eq(book.storyId, draft.id));
        expect(books).toHaveLength(0);
    });

    it("a Page text edit persists and survives regeneration of a different Page", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);

        const edited = await h.caller.story.updatePageText({
            childId: child.id,
            storyId: ready.id,
            pageNumber: 1,
            text: "Ayla wakes up with a smile today.",
        });
        expect(edited.text).toBe("Ayla wakes up with a smile today.");

        stubWorryRegeneration("A-FRESH-WORRY-LINE");
        await h.caller.story.regeneratePageText({
            childId: child.id,
            storyId: ready.id,
            pageNumber: 2,
        });

        const after = await h.caller.story.get({
            childId: child.id,
            storyId: ready.id,
        });
        expect(after.pages.find((p) => p.pageNumber === 1)?.text).toBe(
            "Ayla wakes up with a smile today.",
        );
        expect(after.pages.find((p) => p.pageNumber === 2)?.text).toContain(
            "A-FRESH-WORRY-LINE",
        );
    });

    it("Finalise freezes Page text, art, Cover and the pinned Skeleton and Profile Versions into a Book", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);

        const frozen = await h.caller.story.finalise({
            childId: child.id,
            storyId: ready.id,
        });
        expect(frozen.storyId).toBe(ready.id);
        expect(frozen.childId).toBe(child.id);
        expect(frozen.content).toMatchObject({
            title: TITLE,
            dedication: DEDICATION,
            skeletonVersionId: ready.skeletonVersionId,
            profileVersionId: ready.profileVersionId,
            coverKey: ready.coverKey,
        });
        expect(frozen.content.parentLetter?.conversationPrompts).toHaveLength(
            3,
        );
        expect(frozen.content.pages).toEqual(
            ready.pages.map((p) => ({
                pageNumber: p.pageNumber,
                text: p.text,
                artKey: p.artKey,
            })),
        );
        for (const p of frozen.content.pages) {
            expect(p.artKey).toBeTruthy();
        }

        const [storyRow] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, ready.id));
        expect(storyRow?.status).toBe("finalised");
    });

    it("a Profile edit after Finalise does not change the Book (ADR 0002)", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);
        const frozen = await h.caller.story.finalise({
            childId: child.id,
            storyId: ready.id,
        });

        await h.caller.child.update({
            childId: child.id,
            name: "Zeynep",
            appearance: { ...PROFILE.appearance, hairColour: "red" },
        });

        const [after] = await h.db
            .select()
            .from(book)
            .where(eq(book.id, frozen.id));
        expect(after?.content).toEqual(frozen.content);
        expect(JSON.stringify(after?.content)).not.toContain("Zeynep");
    });

    it("a finalised Book cannot be edited or regenerated", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);
        await h.caller.story.finalise({ childId: child.id, storyId: ready.id });

        await expect(
            h.caller.story.updatePageText({
                childId: child.id,
                storyId: ready.id,
                pageNumber: 1,
                text: "Too late to change the words.",
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(
            h.caller.story.regeneratePageText({
                childId: child.id,
                storyId: ready.id,
                pageNumber: 1,
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(
            h.caller.story.updateTitleDedication({
                childId: child.id,
                storyId: ready.id,
                title: "A different title",
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        await expect(
            h.caller.story.finalise({ childId: child.id, storyId: ready.id }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("records retry counts on the Story and stops at the free tier's budget", async () => {
        const child = await createChild();
        const ready = await readyStory(child.id);

        // The free budget is 3 (S12 wires the real tier; paid is generous).
        for (let attempt = 1; attempt <= 3; attempt += 1) {
            stubWorryRegeneration(`REGEN-ATTEMPT-${attempt}`);
            await h.caller.story.regeneratePageText({
                childId: child.id,
                storyId: ready.id,
                pageNumber: 2,
            });
            const [row] = await h.db
                .select()
                .from(story)
                .where(eq(story.id, ready.id));
            expect(row?.textRetryCount).toBe(attempt);
        }

        stubWorryRegeneration("REGEN-OVER-BUDGET");
        await expect(
            h.caller.story.regeneratePageText({
                childId: child.id,
                storyId: ready.id,
                pageNumber: 2,
            }),
        ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    });
});
