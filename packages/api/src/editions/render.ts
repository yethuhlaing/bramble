import type { BookContent } from "@bramble/db/schema/book";
import type { EditionMedium } from "@bramble/db/schema/edition";
import type { Storage, StorageKey } from "@bramble/storage";
import {
    TEXT_WELL_FRACTION,
    type Format,
    type TextPlacement,
} from "@bramble/story";
import fontkit from "@pdf-lib/fontkit";
import {
    degrees,
    PDFDocument,
    rgb,
    StandardFonts,
    type PDFFont,
    type PDFImage,
    type PDFPage,
} from "pdf-lib";

import { ANDIKA_REGULAR_BASE64 } from "./fonts/andika";

/**
 * Edition renderers (S11, ADR 0002; layout per ADR 0012). Every renderer is
 * a pure function of `book.content` (art is read by its frozen storage
 * keys), so rendering is idempotent and a failed render can simply be run
 * again — the Book is never read-modified, only read.
 *
 * The page is the picture. Art fills the page edge to edge, and the words
 * are set over the Text Well — the quiet bottom band every illustration
 * leaves free — on a soft paper scrim so they read whatever the model drew
 * there. The Cover's well is at the top, for the title: the title is never
 * painted into the art.
 *
 * Watermarking is a renderer OPTION: S12 decides when it is on (free-tier
 * Books, ADR 0004); this module only knows how to stamp it.
 */

export type RenderOptions = {
    /** Stamped into PDF pages and flagged in the web payload (ADR 0004). */
    watermark: boolean;
};

export const WATERMARK_TEXT = "FREE PREVIEW";

/** The Format a Book was drawn in; one made before Formats is portrait. */
export function formatOf(content: Pick<BookContent, "format">): Format {
    return content.format ?? "portrait";
}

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
    pages: Array<{
        pageNumber: number;
        text: string;
        artKey: string | null;
        /** Which band the words sit over. Absent on an older payload: bottom. */
        textPlacement?: TextPlacement;
    }>;
    coverKey: string | null;
    /** The Format the art was drawn in, so the reader lays the page out to it. */
    format: Format;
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
            .map(({ pageNumber, text, artKey, textPlacement }) => ({
                pageNumber,
                text,
                artKey,
                textPlacement: textPlacement ?? "bottom",
            })),
        coverKey: content.coverKey,
        format: formatOf(content),
    };
}

/* -------------------------------------------------------------------------
 * PDF Editions: screen and print are DISTINCT outputs, not one file
 * relabelled — different page geometry, margins and bleed.
 * ---------------------------------------------------------------------- */

export type PdfMedium = Exclude<EditionMedium, "web">;

export type PdfGeometry = {
    width: number;
    height: number;
    margin: number;
    bleed: number;
};

/**
 * Page geometry in PDF points (1/72 inch), per medium and Format.
 *
 * - `screen_pdf`: a page sized for a tablet, no bleed, at the Format's ratio.
 * - `print_pdf`: a trim with 1/8" bleed on every edge (the common POD
 *   default; revisit when the POD partner is settled) and a wider safety
 *   margin inside the trim. 6"x9" portrait, 9"x6" landscape, 8"x8" square.
 */
export const PDF_GEOMETRY: Record<PdfMedium, Record<Format, PdfGeometry>> = {
    screen_pdf: {
        portrait: { width: 540, height: 720, margin: 36, bleed: 0 },
        landscape: { width: 720, height: 540, margin: 36, bleed: 0 },
        square: { width: 600, height: 600, margin: 36, bleed: 0 },
    },
    print_pdf: {
        portrait: { width: 450 + 18, height: 648 + 18, margin: 54, bleed: 9 },
        landscape: { width: 648 + 18, height: 450 + 18, margin: 54, bleed: 9 },
        square: { width: 576 + 18, height: 576 + 18, margin: 54, bleed: 9 },
    },
};

/** Greedy word wrap for a font at a given size. */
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
 * Andika covers Latin, Greek and Cyrillic in full; a character outside it
 * (an emoji, say) is substituted rather than failing the render.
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

const PAPER = rgb(0.985, 0.97, 0.94);
const INK = rgb(0.13, 0.11, 0.1);
const PLACEHOLDER = rgb(0.93, 0.93, 0.95);

/**
 * Art edge to edge, the way `object-fit: cover` does it: scaled to fill the
 * whole page and centred, the overflow clipped by the page itself.
 */
function drawArtFull(page: PDFPage, image: PDFImage | null) {
    const { width, height } = page.getSize();
    if (!image) {
        page.drawRectangle({ x: 0, y: 0, width, height, color: PLACEHOLDER });
        return;
    }
    const scale = Math.max(width / image.width, height / image.height);
    const drawn = { width: image.width * scale, height: image.height * scale };
    page.drawImage(image, {
        x: (width - drawn.width) / 2,
        y: (height - drawn.height) / 2,
        ...drawn,
    });
}

/**
 * The scrim: a band of paper at low opacity over the Text Well, so the
 * words read even when the model ignored the "keep it quiet" rule. Several
 * stacked, thinning strips stand in for a gradient, which pdf-lib's simple
 * API does not draw.
 */
function drawScrim(
    page: PDFPage,
    band: { y: number; height: number },
    edge: "top" | "bottom",
) {
    const { width } = page.getSize();
    const strips = 6;
    const stripHeight = band.height / strips;
    for (let index = 0; index < strips; index += 1) {
        // Strongest at the page edge, fading toward the picture.
        const fromEdge = edge === "bottom" ? index : strips - 1 - index;
        const opacity = 0.9 - (fromEdge / strips) * 0.55;
        page.drawRectangle({
            x: 0,
            y: band.y + index * stripHeight,
            width,
            height: stripHeight + 0.5,
            color: PAPER,
            opacity,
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

/** Fits a block of lines into a height by shrinking the size if it must. */
function fitLines(
    text: string,
    font: PDFFont,
    maxWidth: number,
    maxHeight: number,
    startSize: number,
    minSize: number,
    leading: number,
): { lines: string[]; size: number } {
    let size = startSize;
    for (;;) {
        const lines = wrapText(text, font, size, maxWidth);
        if (lines.length * size * leading <= maxHeight || size <= minSize) {
            return { lines, size };
        }
        size -= 1;
    }
}

/**
 * Renders a Book as a PDF: the Cover, then one page per Page, each the art
 * edge to edge with the words over its Text Well. The two media differ in
 * geometry, margins and bleed; the Format decides the page's shape.
 *
 * Art is fetched in parallel: a twelve-page Book is thirteen objects, and
 * serial fetches were most of a render's wall time.
 *
 * Throws when an art object the Book references is missing from storage:
 * the render FAILED and can be retried; the Book itself is untouched.
 */
export async function renderPdfEdition(
    storage: Storage,
    content: BookContent,
    options: RenderOptions & { medium: PdfMedium },
): Promise<Uint8Array> {
    const format = formatOf(content);
    const geometry = PDF_GEOMETRY[options.medium][format];
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(
        Uint8Array.from(Buffer.from(ANDIKA_REGULAR_BASE64, "base64")),
        { subset: true },
    );
    const stampFont = await doc.embedFont(StandardFonts.HelveticaBold);

    const ordered = [...content.pages].sort(
        (a, b) => a.pageNumber - b.pageNumber,
    );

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
    const [cover, ...art] = await Promise.all([
        fetchArt(content.coverKey),
        ...ordered.map((p) => fetchArt(p.artKey)),
    ]);

    // Content sits inside the trim; the bleed is extra canvas around it.
    const inset = geometry.bleed + geometry.margin;
    const contentWidth = geometry.width - inset * 2;
    const wellHeight = geometry.height * TEXT_WELL_FRACTION;

    const addPage = () => doc.addPage([geometry.width, geometry.height]);

    // The Cover: art edge to edge, the title set over the well at the top.
    {
        const page = addPage();
        drawArtFull(page, cover ?? null);
        const band = { y: geometry.height - wellHeight, height: wellHeight };
        drawScrim(page, band, "top");

        const title = encodable(content.title ?? "A Story", font);
        const titleBlock = fitLines(
            title,
            font,
            contentWidth,
            wellHeight * 0.6,
            30,
            18,
            1.2,
        );
        let y = geometry.height - inset - titleBlock.size;
        for (const line of titleBlock.lines) {
            page.drawText(line, {
                x:
                    inset +
                    (contentWidth -
                        font.widthOfTextAtSize(line, titleBlock.size)) /
                        2,
                y,
                size: titleBlock.size,
                font,
                color: INK,
            });
            y -= titleBlock.size * 1.2;
        }
        if (content.dedication) {
            y -= 6;
            const dedication = encodable(content.dedication, font);
            for (const line of wrapText(dedication, font, 12, contentWidth)) {
                if (y < band.y + 8) break;
                page.drawText(line, {
                    x:
                        inset +
                        (contentWidth - font.widthOfTextAtSize(line, 12)) / 2,
                    y,
                    size: 12,
                    font,
                    color: rgb(0.35, 0.33, 0.32),
                });
                y -= 16;
            }
        }
        if (options.watermark) drawWatermark(page, stampFont);
    }

    // One PDF page per Page: art edge to edge, words over the Text Well —
    // the bottom band unless the Guardian moved this page's words up.
    ordered.forEach((bookPage, index) => {
        const page = addPage();
        drawArtFull(page, art[index] ?? null);
        const top = (bookPage.textPlacement ?? "bottom") === "top";
        const band = top
            ? { y: geometry.height - wellHeight, height: wellHeight }
            : { y: 0, height: wellHeight };
        drawScrim(page, band, top ? "top" : "bottom");

        const text = encodable(bookPage.text, font);
        const block = fitLines(
            text,
            font,
            contentWidth,
            wellHeight - inset - 14,
            16,
            10,
            1.4,
        );
        const blockHeight = block.lines.length * block.size * 1.4;
        // Centred vertically within the well: above the page number at
        // the bottom, under the trim at the top.
        const free = top
            ? wellHeight - inset
            : wellHeight - inset / 2 - 12;
        let y = top
            ? band.y + (free - blockHeight) / 2 + blockHeight - block.size
            : inset / 2 + 12 + (free - blockHeight) / 2 + blockHeight - block.size;
        for (const line of block.lines) {
            // Centred, as the reader sets it, so both read the same way.
            page.drawText(line, {
                x:
                    inset +
                    (contentWidth - font.widthOfTextAtSize(line, block.size)) /
                        2,
                y,
                size: block.size,
                font,
                color: INK,
            });
            y -= block.size * 1.4;
        }
        page.drawText(String(bookPage.pageNumber), {
            x: geometry.width / 2 - 3,
            y: inset / 2,
            size: 9,
            font,
            color: rgb(0.45, 0.43, 0.42),
        });
        if (options.watermark) drawWatermark(page, stampFont);
    });

    return doc.save();
}
