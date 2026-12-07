import fontkit, { type Font, type GlyphRun } from "@pdf-lib/fontkit";

import { ANDIKA_REGULAR_BASE64 } from "./fonts/andika";

/**
 * Typesetting for frames (FM2). The frame baker sets the Page's words in
 * the Book's own face, Andika, and it does so as outlines, not as SVG
 * `<text>`: the rasteriser's SVG renderer (librsvg under libvips) reads
 * fonts from the system, not from the document, so a `<text>` element
 * would fall back to whatever the host has installed and a frame baked on
 * one machine would not match a frame baked on another. Glyph outlines
 * are the same bytes everywhere.
 *
 * Measurement, wrapping and fitting mirror the screen PDF
 * (`packages/api/src/editions/render.ts`), so a Page reads the same way on
 * paper and on screen.
 */

let cached: Font | undefined;

/** The one face, decoded once per process. */
export function andika(): Font {
    cached ??= fontkit.create(
        Uint8Array.from(Buffer.from(ANDIKA_REGULAR_BASE64, "base64")),
    );
    return cached;
}

/** Width of a run of text at a size, in the same units as the size. */
export function widthOfText(font: Font, text: string, size: number): number {
    if (text.length === 0) return 0;
    return (font.layout(text).advanceWidth / font.unitsPerEm) * size;
}

/**
 * Andika covers Latin, Greek and Cyrillic in full; a character outside it
 * (an emoji, say) is substituted rather than failing the bake.
 */
export function encodable(font: Font, text: string): string {
    return [...text]
        .map((ch) => {
            const codePoint = ch.codePointAt(0);
            return codePoint !== undefined &&
                font.hasGlyphForCodePoint(codePoint)
                ? ch
                : "?";
        })
        .join("");
}

/** Greedy word wrap for a font at a given size. */
export function wrapText(
    font: Font,
    text: string,
    size: number,
    maxWidth: number,
): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split(/\n+/)) {
        let line = "";
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
            const candidate = line ? `${line} ${word}` : word;
            if (widthOfText(font, candidate, size) <= maxWidth || !line) {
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

/** Fits a block of lines into a height by shrinking the size if it must. */
export function fitLines(
    font: Font,
    text: string,
    maxWidth: number,
    maxHeight: number,
    startSize: number,
    minSize: number,
    leading: number,
): { lines: string[]; size: number } {
    let size = startSize;
    for (;;) {
        const lines = wrapText(font, text, size, maxWidth);
        if (lines.length * size * leading <= maxHeight || size <= minSize) {
            return { lines, size };
        }
        size -= 1;
    }
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * One line of text as SVG glyph outlines, the baseline's left end at
 * `(x, y)` in SVG (y-down) coordinates. Font units are y-up, so each glyph
 * is flipped as it is scaled.
 */
export function textPaths(
    font: Font,
    text: string,
    x: number,
    y: number,
    size: number,
    attributes: string,
): string {
    if (text.length === 0) return "";
    const run: GlyphRun = font.layout(text);
    const scale = size / font.unitsPerEm;
    let pen = 0;
    const parts: string[] = [];
    run.glyphs.forEach((glyph, index) => {
        const position = run.positions[index];
        const d = glyph.path.toSVG();
        if (d) {
            const gx = x + (pen + (position?.xOffset ?? 0)) * scale;
            const gy = y - (position?.yOffset ?? 0) * scale;
            parts.push(
                `<path d="${d}" transform="translate(${round(gx)} ${round(gy)}) scale(${round(scale)} ${round(-scale)})" ${attributes}/>`,
            );
        }
        pen += position?.xAdvance ?? glyph.advanceWidth;
    });
    return parts.join("");
}
