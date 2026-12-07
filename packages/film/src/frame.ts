import sharp, { type Sharp } from "sharp";

import {
    TEXT_WELL_FRACTION,
    type Format,
    type TextPlacement,
} from "@bramble/story/settings";

import {
    andika,
    encodable,
    fitLines,
    textPaths,
    widthOfText,
    wrapText,
} from "./typeset";

/**
 * The frame baker (FM2, ADR 0013). One PNG per Page at the Format's pixel
 * size: art edge to edge, the Text Well scrim and the Page's words in the
 * Book's face, laid out by the same rules the screen PDF uses
 * (`packages/api/src/editions/render.ts`), so the Film looks like the Book.
 * The Cover carries the title in the top well. The free-tier watermark is
 * stamped here (ADR 0004); the caller decides whether it is on.
 *
 * The frame is the asset: it is the only thing the stitcher reads, so the
 * stitcher can be swapped without touching generation. A pure function of
 * Page content, Format and options — same input, same bytes — with no
 * knowledge of the database or of storage.
 */

export type FrameOptions = {
    /** Stamp the free-tier mark across the picture (ADR 0004). */
    watermark: boolean;
};

export type FrameInput =
    | {
          kind: "cover";
          title: string;
          dedication?: string | null;
          /** Encoded image bytes (JPEG, PNG, WebP…); null draws a placeholder. */
          art: Uint8Array | null;
      }
    | {
          kind: "page";
          pageNumber: number;
          text: string;
          textPlacement?: TextPlacement | null;
          art: Uint8Array | null;
      };

export type FrameSize = { width: number; height: number };

/** 9:16, 16:9 and 1:1 at 1080 lines (PRD 17.9). */
export const FRAME_SIZE: Record<Format, FrameSize> = {
    portrait: { width: 1080, height: 1920 },
    landscape: { width: 1920, height: 1080 },
    square: { width: 1080, height: 1080 },
};

/**
 * The screen PDF's page in points, the unit the layout rules are written
 * in. A frame scales those rules by height, so a 16pt line on the PDF is
 * the same share of the frame's height on screen.
 */
const SCREEN_PDF: Record<Format, { height: number; margin: number }> = {
    portrait: { height: 720, margin: 36 },
    landscape: { height: 540, margin: 36 },
    square: { height: 600, margin: 36 },
};

const PAPER = "rgb(251,247,240)"; // pdf rgb(0.985, 0.97, 0.94)
const INK = "rgb(33,28,26)"; // pdf rgb(0.13, 0.11, 0.1)
const PLACEHOLDER = { r: 237, g: 237, b: 242 }; // pdf rgb(0.93, 0.93, 0.95)
const PAGE_NUMBER_INK = "rgb(115,110,107)";
const DEDICATION_INK = "rgb(89,84,82)";
const WATERMARK_TEXT = "FREE PREVIEW";
const WATERMARK_INK = "rgb(153,153,166)";

/**
 * The scrim: paper at low opacity over the Text Well, strongest at the
 * frame's edge and fading toward the picture, so the words read even when
 * the model ignored the "keep it quiet" rule. The PDF draws it as six
 * strips from 0.90 to 0.45; a gradient over the same span is the same veil
 * without the steps.
 */
function scrimSvg(
    size: FrameSize,
    band: { top: number; height: number },
    edge: "top" | "bottom",
): string {
    // Stops must ascend, so the gradient runs top to bottom and the edge's
    // opacity goes wherever the edge is.
    const [topOpacity, bottomOpacity] =
        edge === "top" ? [0.9, 0.45] : [0.45, 0.9];
    return (
        `<defs><linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0%" stop-color="${PAPER}" stop-opacity="${topOpacity}"/>` +
        `<stop offset="100%" stop-color="${PAPER}" stop-opacity="${bottomOpacity}"/>` +
        `</linearGradient></defs>` +
        `<rect x="0" y="${band.top}" width="${size.width}" height="${band.height}" fill="url(#scrim)"/>`
    );
}

function watermarkSvg(size: FrameSize, scale: number): string {
    const font = andika();
    const fontSize = 42 * scale;
    const x = size.width * 0.14;
    // pdf-lib's y is the baseline measured from the bottom edge.
    const y = size.height - size.height * 0.4;
    // pdf-lib rotates counter-clockwise; SVG's positive angle is clockwise.
    return `<g transform="rotate(-35 ${x} ${y})">${textPaths(
        font,
        WATERMARK_TEXT,
        x,
        y,
        fontSize,
        `fill="${WATERMARK_INK}" fill-opacity="0.25"`,
    )}</g>`;
}

/** Centred line of ink across the content width, baseline at SVG `y`. */
function centredLine(
    text: string,
    y: number,
    fontSize: number,
    inset: number,
    contentWidth: number,
    fill: string,
): string {
    const font = andika();
    const x = inset + (contentWidth - widthOfText(font, text, fontSize)) / 2;
    return textPaths(font, text, x, y, fontSize, `fill="${fill}"`);
}

function overlaySvg(
    input: FrameInput,
    format: Format,
    options: FrameOptions,
): string {
    const size = FRAME_SIZE[format];
    const pdf = SCREEN_PDF[format];
    const scale = size.height / pdf.height;
    const inset = pdf.margin * scale;
    const contentWidth = size.width - inset * 2;
    const wellHeight = size.height * TEXT_WELL_FRACTION;
    const font = andika();
    const parts: string[] = [];

    if (input.kind === "cover") {
        const band = { top: 0, height: wellHeight };
        parts.push(scrimSvg(size, band, "top"));
        const title = encodable(font, input.title || "A Story");
        const block = fitLines(
            font,
            title,
            contentWidth,
            wellHeight * 0.6,
            30 * scale,
            18 * scale,
            1.2,
        );
        // Baseline: pdf y = H - inset - size, i.e. SVG y = inset + size.
        let y = inset + block.size;
        for (const line of block.lines) {
            parts.push(
                centredLine(line, y, block.size, inset, contentWidth, INK),
            );
            y += block.size * 1.2;
        }
        if (input.dedication) {
            y += 6 * scale;
            const dedication = encodable(font, input.dedication);
            for (const line of wrapText(
                font,
                dedication,
                12 * scale,
                contentWidth,
            )) {
                if (y > band.height - 8 * scale) break;
                parts.push(
                    centredLine(
                        line,
                        y,
                        12 * scale,
                        inset,
                        contentWidth,
                        DEDICATION_INK,
                    ),
                );
                y += 16 * scale;
            }
        }
    } else {
        const top = (input.textPlacement ?? "bottom") === "top";
        const band = top
            ? { top: 0, height: wellHeight }
            : { top: size.height - wellHeight, height: wellHeight };
        parts.push(scrimSvg(size, band, top ? "top" : "bottom"));

        const text = encodable(font, input.text);
        const block = fitLines(
            font,
            text,
            contentWidth,
            wellHeight - inset - 14 * scale,
            16 * scale,
            10 * scale,
            1.4,
        );
        const blockHeight = block.lines.length * block.size * 1.4;
        // Centred vertically within the well: above the page number at the
        // bottom, under the margin at the top (the PDF's formula, flipped
        // from y-up points to y-down pixels).
        const free = top
            ? wellHeight - inset
            : wellHeight - inset / 2 - 12 * scale;
        const firstBaselineFromBottom = top
            ? size.height -
              wellHeight +
              (free - blockHeight) / 2 +
              blockHeight -
              block.size
            : inset / 2 +
              12 * scale +
              (free - blockHeight) / 2 +
              blockHeight -
              block.size;
        let y = size.height - firstBaselineFromBottom;
        for (const line of block.lines) {
            parts.push(
                centredLine(line, y, block.size, inset, contentWidth, INK),
            );
            y += block.size * 1.4;
        }
        parts.push(
            textPaths(
                font,
                String(input.pageNumber),
                size.width / 2 - 3 * scale,
                size.height - inset / 2,
                9 * scale,
                `fill="${PAGE_NUMBER_INK}"`,
            ),
        );
    }

    if (options.watermark) parts.push(watermarkSvg(size, scale));

    return (
        `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}">` +
        parts.join("") +
        `</svg>`
    );
}

/**
 * Art edge to edge, the way `object-fit: cover` does it: scaled to fill
 * the whole frame and centred, the overflow cropped. Undecodable or absent
 * art becomes a placeholder panel, as in the PDF; the frame still bakes.
 */
async function artLayer(
    art: Uint8Array | null,
    size: FrameSize,
): Promise<Sharp> {
    if (art) {
        try {
            const resized = await sharp(art)
                .rotate()
                .resize(size.width, size.height, {
                    fit: "cover",
                    position: "centre",
                })
                .removeAlpha()
                .raw()
                .toBuffer();
            return sharp(resized, {
                raw: { width: size.width, height: size.height, channels: 3 },
            });
        } catch {
            // Fall through to the placeholder.
        }
    }
    return sharp({
        create: {
            width: size.width,
            height: size.height,
            channels: 3,
            background: PLACEHOLDER,
        },
    });
}

/**
 * Bakes one frame: a PNG at the Format's pixel size. Throws only on a
 * rasteriser failure; bad art is a placeholder, not an error.
 */
export async function bakeFrame(
    input: FrameInput,
    format: Format,
    options: FrameOptions,
): Promise<Uint8Array> {
    const size = FRAME_SIZE[format];
    const overlay = Buffer.from(overlaySvg(input, format, options));
    const base = await artLayer(input.art, size);
    const png = await base
        .composite([{ input: overlay, top: 0, left: 0 }])
        .png({ compressionLevel: 6 })
        .toBuffer();
    return new Uint8Array(png);
}
