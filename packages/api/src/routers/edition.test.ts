import { book } from "@bramble/db/schema/book";
import { story } from "@bramble/db/schema/story";
import { eq } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { edition } from "@bramble/db/schema/edition";

import { runGenerateStory } from "../jobs/generateStory";
import { runRenderEditions } from "../jobs/renderEditions";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    pageTextOf,
    startComposedStory,
    stubSafeStory,
    STORY_BACK_MATTER,
    STORY_PROFILE,
} from "../testing/story-fixture";

const TITLE = STORY_BACK_MATTER.title;
const DEDICATION = STORY_BACK_MATTER.dedication;

/**
 * S11: Editions (ADR 0002). Rendering a Book for a medium produces an
 * Edition; several Editions, one Book; a re-render never touches the Book.
 * One test per acceptance criterion, at the one seam: the tRPC caller
 * (`edition.render` / `edition.get` / `edition.web`), with the database and
 * the fake storage asserted on directly for persistence, per the harness
 * contract.
 */

describe("Editions: web, screen PDF, print PDF, watermarking (S11)", () => {
    let h: AuthedHarness;

    /** One allow per moderation call, as in story-finalise.test.ts (S10). */
    async function finalisedBook(
        settings?: Parameters<typeof startComposedStory>[0] extends string
            ? { format: "portrait" | "landscape" | "square" }
            : never,
    ) {
        const child = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: child.id });
        const input = startComposedStory(child.id);
        const started = await h.caller.story.start(
            settings
                ? {
                      ...input,
                      brief: {
                          ...input.brief,
                          settings: {
                              format: settings.format,
                              mood: "gentle",
                              setting: "everyday",
                              light: "daylight",
                              season: "spring",
                          },
                      },
                  }
                : input,
        );
        stubSafeStory(h);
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
                "book/render-editions": (payload, step) =>
                    runRenderEditions(
                        {
                            db: h.db,
                            storage: h.context.storage,
                            cache: h.context.cache,
                        },
                        payload,
                        step,
                    ),
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    it("Finalise renders the web Edition and the screen PDF by job, one step each, so a Book is readable and downloadable unasked (ADR 0012)", async () => {
        const { childId, book: frozen } = await finalisedBook();

        expect(h.jobs.published.map((e) => e.name)).toContain(
            "book/render-editions",
        );
        expect(h.jobs.steps).toContain("edition-web");
        expect(h.jobs.steps).toContain("edition-screen_pdf");

        const rows = await h.db
            .select()
            .from(edition)
            .where(eq(edition.bookId, frozen.id));
        expect(rows.map((r) => r.medium).sort()).toEqual(["screen_pdf", "web"]);

        // The reader opens what the job made, with no render of its own.
        const before = rows.length;
        const reader = await h.caller.edition.web({
            childId,
            bookId: frozen.id,
        });
        expect(reader.pages).toHaveLength(6);
        expect(reader.format).toBe("portrait");
        const after = await h.db
            .select()
            .from(edition)
            .where(eq(edition.bookId, frozen.id));
        expect(after).toHaveLength(before);

        // The download is the job's PDF, signed for a short while.
        const download = await h.caller.edition.download({
            childId,
            bookId: frozen.id,
        });
        expect(download.url).toMatch(
            /^https:\/\/signed\.test\.invalid\/private\/edition\//,
        );
        expect(download.fileName).toMatch(/\.pdf$/);
    });

    it("a Book with no Editions yet gets them on first open and first download, through the same renderer (ADR 0012)", async () => {
        const { childId, book: frozen } = await finalisedBook();
        // As if the job never ran: a Book from before, or a job that failed.
        await h.db.delete(edition).where(eq(edition.bookId, frozen.id));

        const reader = await h.caller.edition.web({
            childId,
            bookId: frozen.id,
        });
        expect(reader.pages).toHaveLength(6);
        const download = await h.caller.edition.download({
            childId,
            bookId: frozen.id,
        });
        expect(download.url).toBeTruthy();

        const rows = await h.db
            .select()
            .from(edition)
            .where(eq(edition.bookId, frozen.id));
        expect(rows.map((r) => r.medium).sort()).toEqual(["screen_pdf", "web"]);
    });

    it("a landscape Book's PDF is a landscape page: the Format decides the geometry (ADR 0012)", async () => {
        const { childId, book: frozen } = await finalisedBook({
            format: "landscape",
        });
        expect(frozen.content.format).toBe("landscape");

        const rendered = await h.caller.edition.render({
            childId,
            bookId: frozen.id,
            medium: "screen_pdf",
        });
        const stored = await h.storage.get(
            "private",
            rendered.storageKey as Parameters<typeof h.storage.get>[1],
        );
        const doc = await PDFDocument.load(stored!.body);
        expect(doc.getPage(0).getSize()).toEqual({ width: 720, height: 540 });
        expect(doc.getPageCount()).toBe(7);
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
        expect(reader.pages[0]?.text).toContain(pageTextOf("opening"));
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
