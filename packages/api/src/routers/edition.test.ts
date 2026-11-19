import { book } from "@cartoon/db/schema/book";
import { scenario, skeletonVersion, story } from "@cartoon/db/schema/story";
import type { Skeleton } from "@cartoon/story";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * S11: Editions (ADR 0002). Rendering a Book for a medium produces an
 * Edition; several Editions, one Book; a re-render never touches the Book.
 * One test per acceptance criterion, at the one seam: the tRPC caller
 * (`edition.render` / `edition.get` / `edition.web`), with the database and
 * the fake storage asserted on directly for persistence, per the harness
 * contract.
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

describe("Editions: web, screen PDF, print PDF, watermarking (S11)", () => {
    let h: AuthedHarness;
    let scenarioId: string;

    /** One allow per moderation call, as in story-finalise.test.ts (S10). */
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

    /** Creates a Child, generates a Story and finalises it into a Book. */
    async function finalisedBook() {
        const child = await h.caller.child.create({ ...PROFILE });
        await h.caller.characterSheet.generate({ childId: child.id });
        const started = await h.caller.story.start({
            childId: child.id,
            scenarioId,
            kind: "short",
            intakeAnswers: { worry: WORRY },
        });
        stubSafeGeneration();
        await h.caller.story.generate({
            childId: child.id,
            storyId: started.id,
        });
        const frozen = await h.caller.story.finalise({
            childId: child.id,
            storyId: started.id,
        });
        return { childId: child.id, storyId: started.id, book: frozen };
    }

    afterEach(() => h.reset());

    // These are S11's medium tests, not tier tests: run them as a paid
    // Guardian so the S12 free-tier watermark (tier.test.ts) stays out of
    // the way and `watermark` is exactly what each test asks for.
    beforeEach(() => h.payments.setUnlocked(h.userId));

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

    it("an Edition renders from a Book, and a re-render leaves the Book untouched (ADR 0002)", async () => {
        const { childId, storyId, book: frozen } = await finalisedBook();

        const first = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "screen_pdf",
        });
        expect(first.bookId).toBe(frozen.id);
        expect(first.medium).toBe("screen_pdf");

        const second = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "screen_pdf",
        });
        expect(second.id).not.toBe(first.id);

        // Several Editions, one Book: the Book and its Story are untouched.
        const [bookAfter] = await h.db
            .select()
            .from(book)
            .where(eq(book.id, frozen.id));
        expect(bookAfter?.content).toEqual(frozen.content);
        const [storyAfter] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId));
        expect(storyAfter?.status).toBe("finalised");
    });

    it("the web Edition payload carries everything the browser reader needs: ordered pages with text and signed art URLs", async () => {
        const { childId, book: frozen } = await finalisedBook();

        await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "web",
        });
        const reader = await h.caller.edition.web({
            childId,
            bookId: frozen.id,
        });

        expect(reader.title).toBe(TITLE);
        expect(reader.dedication).toBe(DEDICATION);
        expect(reader.watermark).toBe(false);
        expect(reader.pages.map((p) => p.pageNumber)).toEqual([
            1, 2, 3, 4, 5, 6,
        ]);
        expect(reader.pages[0]?.text).toContain("SAFE-PAGE-OPENING");
        // Art is served by signed URL into the private bucket, never a key.
        expect(reader.coverUrl).toMatch(
            /^https:\/\/signed\.test\.invalid\/private\//,
        );
        for (const p of reader.pages) {
            expect(p.artUrl).toMatch(
                /^https:\/\/signed\.test\.invalid\/private\//,
            );
        }
    });

    it("screen and print PDFs are distinct outputs: different page geometry, not one file relabelled", async () => {
        const { childId, book: frozen } = await finalisedBook();

        const screen = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "screen_pdf",
        });
        const print = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "print_pdf",
        });
        expect(print.storageKey).not.toBe(screen.storageKey);

        const bytesOf = async (key: string) => {
            const stored = await h.storage.get(
                "private",
                key as Parameters<typeof h.storage.get>[1],
            );
            expect(stored?.contentType).toBe("application/pdf");
            return stored!.body;
        };
        const screenDoc = await PDFDocument.load(
            await bytesOf(screen.storageKey),
        );
        const printDoc = await PDFDocument.load(
            await bytesOf(print.storageKey),
        );

        // Cover + 6 Pages each, but on different page geometry: a 3:4
        // tablet page versus a 6"x9" trim with 1/8" bleed all round.
        expect(screenDoc.getPageCount()).toBe(7);
        expect(printDoc.getPageCount()).toBe(7);
        expect(screenDoc.getPage(0).getSize()).toEqual({
            width: 540,
            height: 720,
        });
        expect(printDoc.getPage(0).getSize()).toEqual({
            width: 468,
            height: 666,
        });
    });

    it("rendered Editions persist in the private bucket and are served by short-lived signed URL", async () => {
        const { childId, book: frozen } = await finalisedBook();

        const rendered = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "screen_pdf",
        });

        // Persisted under the Child's tenant prefix in the PRIVATE bucket
        // (the S15 purge walks `edition/<childId>/`), absent from public.
        expect(rendered.storageKey).toMatch(
            new RegExp(`^edition/${childId}/${frozen.id}/screen_pdf/`),
        );
        expect(h.storage.keys("private")).toContain(rendered.storageKey);
        expect(h.storage.keys("public")).not.toContain(rendered.storageKey);

        const fetched = await h.caller.edition.get({
            childId,
            editionId: rendered.id,
        });
        expect(fetched.url).toBe(
            `https://signed.test.invalid/private/${rendered.storageKey}?expires=900`,
        );
    });

    it("a failed render can be retried without unfinalising the Book", async () => {
        const { childId, storyId, book: frozen } = await finalisedBook();

        // One transient storage failure: the render throws, writes nothing.
        const originalGet = h.storage.get.bind(h.storage);
        h.storage.get = () => {
            throw new Error("storage unavailable");
        };
        await expect(
            h.caller.edition.render({
                childId,
                bookId: frozen.id,
                medium: "print_pdf",
            }),
        ).rejects.toThrow();
        h.storage.get = originalGet;

        // The Book is still a Book and the Story still finalised…
        const [storyAfter] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, storyId));
        expect(storyAfter?.status).toBe("finalised");

        // …so the retry is just another render, from book.content alone.
        const retried = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "print_pdf",
        });
        expect(retried.medium).toBe("print_pdf");
        expect(h.storage.keys("private")).toContain(retried.storageKey);
    });

    it("the watermark renderer option stamps PDF pages and flags the web payload (for S12's free tier)", async () => {
        const { childId, book: frozen } = await finalisedBook();

        const plain = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "screen_pdf",
        });
        const marked = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "screen_pdf",
            watermark: true,
        });
        // Content-addressed keys: watermarked bytes are different bytes.
        expect(marked.storageKey).not.toBe(plain.storageKey);
        expect(marked.watermark).toBe(true);

        await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "web",
            watermark: true,
        });
        const reader = await h.caller.edition.web({
            childId,
            bookId: frozen.id,
        });
        expect(reader.watermark).toBe(true);
    });
});
