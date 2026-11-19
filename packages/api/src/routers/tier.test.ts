import { book } from "@cartoon/db/schema/book";
import { scenario, skeletonVersion, story } from "@cartoon/db/schema/story";
import type { BookContent } from "@cartoon/db/schema/book";
import type { Skeleton } from "@cartoon/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * S12: free tier and one-off unlock (ADR 0004). One test per acceptance
 * criterion, at the one seam (the tRPC caller). Payment state lives in Polar
 * and is read through the `payments` interface on the context; the harness
 * fake stands in for Polar, so "paid" here is `setUnlocked` and "Polar down"
 * is `setUnreachable`.
 */

const bands = (guidance: string) =>
    Object.fromEntries(
        ["2-4", "5-7", "8-10"].map((band) => [band, [{ id: "v1", guidance }]]),
    ) as Skeleton["beats"][number]["variants"];

const beat = (id: string, phrase: string) => ({
    id,
    requiredVariables: ["childName"],
    variants: bands(`{{childName}} ${phrase}. {{slot:narration}}`),
});

/** The Short Skeleton: six beats with a real arc and an ENDING (ADR 0004). */
const SHORT_PHRASES: Array<[string, string]> = [
    ["s-opening", "wakes with the sun"],
    ["s-worry", "feels a flutter of worry"],
    ["s-comfort", "takes a slow breath"],
    ["s-try", "gives it a try"],
    ["s-succeed", "finds it went well"],
    ["s-close", "falls asleep smiling"],
];

/** The full Skeleton is a DIFFERENT story: nine beats of its own. */
const FULL_PHRASES: Array<[string, string]> = [
    ["f-opening", "hears the big news"],
    ["f-question", "asks what will change"],
    ["f-worry", "lies awake wondering"],
    ["f-plan", "makes a little plan"],
    ["f-setback", "hits a bump"],
    ["f-help", "asks for help"],
    ["f-retry", "tries once more"],
    ["f-succeed", "feels ten feet tall"],
    ["f-close", "tells the whole family"],
];

const SHORT_SKELETON: Skeleton = {
    kind: "short",
    beats: SHORT_PHRASES.map(([id, phrase]) => beat(id, phrase)),
};
const FULL_SKELETON: Skeleton = {
    kind: "full",
    beats: FULL_PHRASES.map(([id, phrase]) => beat(id, phrase)),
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

describe("Free tier and one-off unlock (S12, ADR 0004)", () => {
    let h: AuthedHarness;
    let scenarioId: string;
    let shortVersionId: string;
    let fullVersionId: string;

    function stubSafeGeneration() {
        h.ai.stubText(WORRY, ALLOW);
        h.ai.stubText("the title and the dedication", {
            title: TITLE,
            dedication: "For Ayla.",
        });
        h.ai.stubText(TITLE, ALLOW);
        h.ai.stubText("Parent Letter", {
            whatItDoes: "This Story helps Ayla rehearse a big change.",
            howToUse: "Read it together at bedtime.",
            promptOne: "What was Ayla worried about?",
            promptTwo: "What helped?",
            promptThree: "What would you pack?",
        });
        h.ai.stubText("This Story helps", ALLOW);
        for (const [id, phrase] of [...SHORT_PHRASES, ...FULL_PHRASES]) {
            const narration = `SAFE-${id.toUpperCase()}`;
            h.ai.stubText(`${phrase}. {{slot:`, { narration });
            h.ai.stubText(narration, ALLOW);
        }
    }

    async function startedStory(kind: "short" | "full") {
        const child = await h.caller.child.create({ ...PROFILE });
        await h.caller.characterSheet.generate({ childId: child.id });
        const started = await h.caller.story.start({
            childId: child.id,
            scenarioId,
            kind,
            intakeAnswers: { worry: WORRY },
        });
        return { childId: child.id, storyId: started.id, started };
    }

    async function finalisedBook(kind: "short" | "full") {
        const { childId, storyId } = await startedStory(kind);
        stubSafeGeneration();
        await h.caller.story.generate({ childId, storyId });
        const frozen = await h.caller.story.finalise({ childId, storyId });
        return { childId, storyId, book: frozen };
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
        shortVersionId = crypto.randomUUID();
        fullVersionId = crypto.randomUUID();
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
        await h.db.insert(skeletonVersion).values([
            {
                id: shortVersionId,
                scenarioId,
                kind: "short",
                version: 1,
                content: SHORT_SKELETON,
                status: "live",
            },
            {
                id: fullVersionId,
                scenarioId,
                kind: "full",
                version: 1,
                content: FULL_SKELETON,
                status: "live",
            },
        ]);
    });

    it("a free-tier Guardian gets a complete six-Page watermarked Book from the Short Skeleton — not a truncated full Book, and no card required", async () => {
        // No `setUnlocked` call anywhere: this Guardian has no payment state.
        const { childId, storyId, book: frozen } = await finalisedBook("short");

        // Pinned to the SHORT Skeleton version, not the full one.
        const [storyRow] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId));
        expect(storyRow?.skeletonVersionId).toBe(shortVersionId);
        expect(storyRow?.skeletonVersionId).not.toBe(fullVersionId);

        // Six Pages, each from a Short Skeleton beat, ending included —
        // and none of them is a page of the nine-beat full story.
        const [bookRow] = await h.db
            .select()
            .from(book)
            .where(eq(book.id, frozen.id));
        const content = bookRow?.content as BookContent;
        expect(content.pages.map((p) => p.pageNumber)).toEqual([
            1, 2, 3, 4, 5, 6,
        ]);
        expect(content.pages[5]?.text).toContain("SAFE-S-CLOSE");
        for (const p of content.pages) {
            expect(p.text).not.toContain("SAFE-F-");
        }

        // Rendering a free-tier Book is watermarked, whatever was asked for.
        await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "web",
        });
        const reader = await h.caller.edition.web({
            childId,
            bookId: frozen.id,
        });
        expect(reader.watermark).toBe(true);
        expect(reader.pages).toHaveLength(6);
    });

    it("a full Book needs the paid tier: refused for free, allowed once Polar says paid — with no tier column written anywhere", async () => {
        const { childId } = await startedStory("short");

        await expect(
            h.caller.story.start({
                childId,
                scenarioId,
                kind: "full",
                intakeAnswers: { worry: WORRY },
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });

        // The unlock flips in Polar (the fake here) and NOWHERE in our
        // database: the same call now passes with no row updated.
        h.payments.setUnlocked(h.userId);
        const started = await h.caller.story.start({
            childId,
            scenarioId,
            kind: "full",
            intakeAnswers: { worry: WORRY },
        });
        expect(started.skeletonVersionId).toBe(fullVersionId);
    });

    it("a paid Guardian's Book renders unwatermarked", async () => {
        h.payments.setUnlocked(h.userId);
        const { childId, book: frozen } = await finalisedBook("full");

        await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "web",
        });
        const reader = await h.caller.edition.web({
            childId,
            bookId: frozen.id,
        });
        expect(reader.watermark).toBe(false);
        expect(reader.pages).toHaveLength(9);
    });

    it("the retry budget is the tier's, counted on the Story — and keeps enforcing when Polar is unreachable", async () => {
        h.payments.setUnlocked(h.userId);
        // A Story in review (generated, not finalised) can regenerate text.
        const { childId, storyId } = await startedStory("short");
        stubSafeGeneration();
        await h.caller.story.generate({ childId, storyId });

        // Past the free budget of 3, counted on the Story row itself.
        await h.db
            .update(story)
            .set({ textRetryCount: 3 })
            .where(eq(story.id, storyId));

        // A paid Guardian still has budget (25) where free would be refused.
        h.ai.stubText("wakes with the sun. {{slot:", {
            narration: "SAFE-S-OPENING-RETRY",
        });
        h.ai.stubText("SAFE-S-OPENING-RETRY", ALLOW);
        const regenerated = await h.caller.story.regeneratePageText({
            childId,
            storyId,
            pageNumber: 1,
        });
        expect(regenerated.text).toContain("SAFE-S-OPENING-RETRY");
        const [afterPaid] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId));
        expect(afterPaid?.textRetryCount).toBe(4);

        // Polar goes down. Budget enforcement still works: the counter is on
        // the Story, and an unverifiable tier degrades to the free budget
        // rather than crashing or granting more retries.
        h.payments.setUnreachable(true);
        await expect(
            h.caller.story.regeneratePageText({
                childId,
                storyId,
                pageNumber: 1,
            }),
        ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    });
});
