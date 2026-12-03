import type { BookContent } from "@bramble/db/schema/book";
import { createFakeStorage } from "@bramble/storage";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import { renderPdfEdition, renderWebEdition } from "./render";

/**
 * The layout a Book is rendered to is a pure function of its content, so
 * these need no database and no real art: a null art key draws the
 * placeholder panel, and what is under test is where the words go.
 */
const content: BookContent = {
    title: "Ayla and the Monday Morning",
    dedication: "For Ayla, who was brave.",
    parentLetter: null,
    pages: [
        { pageNumber: 1, text: "Ayla wakes up. The room is still.", artKey: null },
        {
            pageNumber: 2,
            text: "Ayla thinks about school. Her tummy is tight.",
            artKey: null,
            textPlacement: "top",
        },
        {
            pageNumber: 3,
            text: "Someone sits with Ayla. Nobody hurries her.",
            artKey: null,
            textPlacement: "bottom",
        },
    ],
    coverKey: null,
    format: "portrait",
    skeletonVersionId: null,
    profileVersionId: "profile-version",
};

describe("Edition layout — where the words sit (ADR 0012)", () => {
    it("carries each page's placement into the web Edition, bottom by default", () => {
        const web = renderWebEdition(content, { watermark: false });
        expect(web.pages.map((page) => page.textPlacement)).toEqual([
            "bottom",
            "top",
            "bottom",
        ]);
    });

    it("renders a PDF with a page whose words are at the top", async () => {
        const storage = createFakeStorage();
        for (const medium of ["screen_pdf", "print_pdf"] as const) {
            const bytes = await renderPdfEdition(storage, content, {
                medium,
                watermark: medium === "screen_pdf",
            });
            const doc = await PDFDocument.load(bytes);
            // The cover and one page per Page, whatever the placement.
            expect(doc.getPageCount()).toBe(1 + content.pages.length);
        }
    });
});
