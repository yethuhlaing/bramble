import type { BookContent } from "@bramble/db/schema/book";
import type { EditionMedium } from "@bramble/db/schema/edition";
import type { Storage, StorageKey } from "@bramble/storage";
import {
    degrees,
    PDFDocument,
    rgb,
    StandardFonts,
    type PDFFont,
    type PDFImage,
    type PDFPage,
} from "pdf-lib";

/**
 * Edition renderers (S11, ADR 0002). Every renderer is a pure function of
 * `book.content` (art is read by its frozen storage keys), so rendering is
 * idempotent and a failed render can simply be run again — the Book is never
 * read-modified, only read.
 *
 * Watermarking is a renderer OPTION: S12 decides when it is on (free-tier
 * Books, ADR 0004); this module only knows how to stamp it.
 */

export type RenderOptions = {
    /** Stamped into PDF pages and flagged in the web payload (ADR 0004). */
    watermark: boolean;
};

export const WATERMARK_TEXT = "FREE PREVIEW";

/* -------------------------------------------------------------------------
 * Web Edition: a structured JSON document the browser reader consumes
 * (W5/W6 build the flip UI on top of it). Art stays as storage keys; the
 * router signs them at read time, so the persisted payload never contains
 * fetchable locations.
 * ---------------------------------------------------------------------- */

export type WebEditionPayload = {
    version: 1;
    medium: "web";
    watermark: boolean;
    title: string | null;
    dedication: string | null;
    parentLetter: BookContent["parentLetter"];
    /** Pages in reading order; `artKey` is signed into a URL at read time. */
    pages: Array<{ pageNumber: number; text: string; artKey: string | null }>;
    coverKey: string | null;
};

export function renderWebEdition(
    content: BookContent,
    options: RenderOptions,
): WebEditionPayload {
    return {
        version: 1,
        medium: "web",
        watermark: options.watermark,
        title: content.title,
        dedication: content.dedication,
        parentLetter: content.parentLetter,
        pages: [...content.pages]
            .sort((a, b) => a.pageNumber - b.pageNumber)
            .map(({ pageNumber, text, artKey }) => ({
                pageNumber,
                text,
                artKey,
            })),
        coverKey: content.coverKey,
    };
}

/* -------------------------------------------------------------------------
 * PDF Editions: screen and print are DISTINCT outputs, not one file
 * relabelled — different page geometry, margins and bleed.
 * ---------------------------------------------------------------------- */

export type PdfMedium = Exclude<EditionMedium, "web">;

/**
 * Page geometry in PDF points (1/72 inch).
 *
 * - `screen_pdf`: a 3:4 page sized for a tablet, no bleed.
 * - `print_pdf`: a 6"x9" trim with 1/8" bleed on every edge (the common
 *   POD default; revisit when the POD partner is settled) and a wider
 *   safety margin inside the trim.
 */
export const PDF_GEOMETRY: Record<
    PdfMedium,
    { width: number; height: number; margin: number; bleed: number }
> = {
    screen_pdf: { width: 540, height: 720, margin: 36, bleed: 0 },
    print_pdf: { width: 450 + 18, height: 648 + 18, margin: 54, bleed: 9 },
};

/** Greedy word wrap for a standard font at a given size. */
function wrapText(
    text: string,
    font: PDFFont,
    size: number,
    maxWidth: number,
): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split(/\n+/)) {
        let line = "";
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
            const candidate = line ? `${line} ${word}` : word;
            if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !line) {
                line = candidate;
            } else {
                lines.push(line);
                line = word;
            }
        }
        if (line) lines.push(line);
    }
    return lines;
}

/**
 * The standard 14 fonts only encode WinAnsi; a Book may carry characters
 * outside it (names above all). Rather than fail the render, substitute the
 * character — typography perfection is explicitly not the goal at v1.
 */
function encodable(text: string, font: PDFFont): string {
    return [...text]
        .map((ch) => {
            try {
                font.encodeText(ch);
                return ch;
            } catch {
                return "?";
            }
        })
        .join("");
}

/** A fetched art object, decoded if pdf-lib can embed it. */
async function embedArt(
    doc: PDFDocument,
    body: Uint8Array,
    contentType: string,
): Promise<PDFImage | null> {
    try {
        return contentType.includes("jpeg") || contentType.includes("jpg")
            ? await doc.embedJpg(body)
            : await doc.embedPng(body);
    } catch {
        // Undecodable bytes: the page still renders, with a placeholder
        // panel where the art would sit.
        return null;
    }
}

function drawArtPanel(
    page: PDFPage,
    image: PDFImage | null,
    box: { x: number; y: number; width: number; height: number },
) {
    if (image) {
        const scale = Math.min(
            box.width / image.width,
            box.height / image.height,
        );
        const width = image.width * scale;
        const height = image.height * scale;
        page.drawImage(image, {
            x: box.x + (box.width - width) / 2,
            y: box.y + (box.height - height) / 2,
            width,
            height,
        });
    } else {
        page.drawRectangle({
            ...box,
            color: rgb(0.93, 0.93, 0.95),
        });
    }
}

function drawWatermark(page: PDFPage, font: PDFFont) {
    const { width, height } = page.getSize();
    const size = 42;
    page.drawText(WATERMARK_TEXT, {
        x: width * 0.14,
        y: height * 0.4,
        size,
        font,
        color: rgb(0.6, 0.6, 0.65),
        opacity: 0.25,
        rotate: degrees(35),
    });
}

/**
 * Renders a Book as a PDF: a cover page (title, dedication, cover art),
 * then one page per Page with the art above the text. Deliberately simple
 * layout; the two media differ in geometry, margins and bleed.
 *
 * Throws when an art object the Book references is missing from storage:
 * the render FAILED and can be retried; the Book itself is untouched.
 */
export async function renderPdfEdition(
    storage: Storage,
    content: BookContent,
    options: RenderOptions & { medium: PdfMedium },
): Promise<Uint8Array> {
    const geometry = PDF_GEOMETRY[options.medium];
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const titleFont = await doc.embedFont(StandardFonts.TimesRomanBold);

    const fetchArt = async (key: string | null): Promise<PDFImage | null> => {
        if (!key) return null;
        const stored = await storage.get("private", key as StorageKey);
        if (!stored) {
            throw new Error(
                `Edition render failed: art object ${key} is missing`,
            );
        }
        return embedArt(doc, stored.body, stored.contentType ?? "");
    };

    // Content sits inside the trim; the bleed is extra canvas around it.
    const inset = geometry.bleed + geometry.margin;
    const contentWidth = geometry.width - inset * 2;

    const addPage = () => doc.addPage([geometry.width, geometry.height]);

    // Cover page.
    {
        const page = addPage();
        const cover = await fetchArt(content.coverKey);
        drawArtPanel(page, cover, {
            x: inset,
            y: geometry.height / 2,
            width: contentWidth,
            height: geometry.height / 2 - inset,
        });
        const title = encodable(content.title ?? "A Story", titleFont);
        const titleSize = 28;
        let y = geometry.height / 2 - titleSize * 1.5;
        for (const line of wrapText(
            title,
            titleFont,
            titleSize,
            contentWidth,
        )) {
            page.drawText(line, {
                x:
                    inset +
                    (contentWidth -
                        titleFont.widthOfTextAtSize(line, titleSize)) /
                        2,
                y,
                size: titleSize,
                font: titleFont,
            });
            y -= titleSize * 1.3;
        }
        if (content.dedication) {
            y -= 12;
            const dedication = encodable(content.dedication, font);
            for (const line of wrapText(dedication, font, 12, contentWidth)) {
                page.drawText(line, {
                    x:
                        inset +
                        (contentWidth - font.widthOfTextAtSize(line, 12)) / 2,
                    y,
                    size: 12,
                    font,
                    color: rgb(0.35, 0.35, 0.4),
                });
                y -= 16;
            }
        }
        if (options.watermark) drawWatermark(page, titleFont);
    }

    // One PDF page per Page: art above, text below.
    const ordered = [...content.pages].sort(
        (a, b) => a.pageNumber - b.pageNumber,
    );
    for (const bookPage of ordered) {
        const page = addPage();
        const art = await fetchArt(bookPage.artKey);
        const textAreaHeight = geometry.height * 0.3;
        drawArtPanel(page, art, {
            x: inset,
            y: inset + textAreaHeight,
            width: contentWidth,
            height: geometry.height - inset * 2 - textAreaHeight,
        });
        const size = 14;
        let y = inset + textAreaHeight - size * 1.5;
        const text = encodable(bookPage.text, font);
        for (const line of wrapText(text, font, size, contentWidth)) {
            page.drawText(line, { x: inset, y, size, font });
            y -= size * 1.45;
        }
        page.drawText(String(bookPage.pageNumber), {
            x: geometry.width / 2,
            y: inset / 2,
            size: 10,
            font,
            color: rgb(0.5, 0.5, 0.55),
        });
        if (options.watermark) drawWatermark(page, titleFont);
    }

    return doc.save();
}
