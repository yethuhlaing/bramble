import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { FORMATS, type Format } from "@bramble/story/settings";

import { FRAME_SIZE, bakeFrame, type FrameInput } from "./frame";

/** A solid red picture, so "art edge to edge" is a pixel we can look at. */
async function redArt(): Promise<Uint8Array> {
    return new Uint8Array(
        await sharp({
            create: {
                width: 96,
                height: 128,
                channels: 3,
                background: { r: 220, g: 30, b: 30 },
            },
        })
            .jpeg()
            .toBuffer(),
    );
}

type Region = { left: number; top: number; width: number; height: number };

/** Pixels in a region dark enough to be ink. */
async function inkPixels(png: Uint8Array, region: Region): Promise<number> {
    const { data } = await sharp(png)
        .extract(region)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    let count = 0;
    for (let i = 0; i < data.length; i += 3) {
        const r = data[i] ?? 255;
        const g = data[i + 1] ?? 255;
        const b = data[i + 2] ?? 255;
        if (r < 90 && g < 90 && b < 90) count += 1;
    }
    return count;
}

async function pixelAt(png: Uint8Array, x: number, y: number) {
    const { data } = await sharp(png)
        .extract({ left: x, top: y, width: 1, height: 1 })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return { r: data[0], g: data[1], b: data[2] };
}

const page = (
    overrides: Partial<Extract<FrameInput, { kind: "page" }>> = {},
): FrameInput => ({
    kind: "page",
    pageNumber: 1,
    text: "Zoë found a tiny door behind the kitchen cupboard.",
    textPlacement: "bottom",
    art: null,
    ...overrides,
});

describe("Frame baker (FM2, ADR 0013)", () => {
    it.each(FORMATS)(
        "bakes a %s Page as a PNG at the Format's pixel size",
        async (format) => {
            const png = await bakeFrame(page(), format, { watermark: false });
            const meta = await sharp(png).metadata();
            expect(meta.format).toBe("png");
            expect([meta.width, meta.height]).toEqual([
                FRAME_SIZE[format].width,
                FRAME_SIZE[format].height,
            ]);
        },
    );

    it("sets the Page's words over the bottom Text Well, and nothing when there are none", async () => {
        const format: Format = "portrait";
        const { width, height } = FRAME_SIZE[format];
        const well = {
            left: 0,
            top: Math.round(height * 0.7),
            width,
            height: height - Math.round(height * 0.7),
        };
        const picture = {
            left: 0,
            top: 0,
            width,
            height: Math.round(height * 0.7),
        };

        const withWords = await bakeFrame(page(), format, { watermark: false });
        expect(await inkPixels(withWords, well)).toBeGreaterThan(500);
        expect(await inkPixels(withWords, picture)).toBe(0);

        const silent = await bakeFrame(page({ text: "" }), format, {
            watermark: false,
        });
        expect(await inkPixels(silent, well)).toBe(0);
    });

    it("moves the words to the top well when the Page asks", async () => {
        const { width, height } = FRAME_SIZE.landscape;
        const topWell = {
            left: 0,
            top: 0,
            width,
            height: Math.round(height * 0.3),
        };
        const png = await bakeFrame(
            page({ textPlacement: "top" }),
            "landscape",
            { watermark: false },
        );
        expect(await inkPixels(png, topWell)).toBeGreaterThan(500);
    });

    it("art fills the frame edge to edge under the scrim", async () => {
        const png = await bakeFrame(page({ art: await redArt() }), "square", {
            watermark: false,
        });
        const corner = await pixelAt(png, 2, 2);
        expect(corner.r).toBeGreaterThan(180);
        expect(corner.g).toBeLessThan(80);
        // Under the scrim the red is veiled with paper, not gone.
        const underScrim = await pixelAt(png, 2, FRAME_SIZE.square.height - 3);
        expect(underScrim.r).toBeGreaterThan(200);
        expect(underScrim.g).toBeGreaterThan(150);
    });

    it("the Cover sets the title in the top well", async () => {
        const { width, height } = FRAME_SIZE.portrait;
        const topWell = {
            left: 0,
            top: 0,
            width,
            height: Math.round(height * 0.3),
        };
        const png = await bakeFrame(
            {
                kind: "cover",
                title: "The Tiny Door",
                dedication: "For Zoë",
                art: null,
            },
            "portrait",
            { watermark: false },
        );
        const meta = await sharp(png).metadata();
        expect([meta.width, meta.height]).toEqual([width, height]);
        expect(await inkPixels(png, topWell)).toBeGreaterThan(500);
    });

    it("stamps the free-tier watermark across the picture when asked (ADR 0004)", async () => {
        const { width, height } = FRAME_SIZE.landscape;
        const middle = {
            left: 0,
            top: Math.round(height * 0.2),
            width,
            height: Math.round(height * 0.5),
        };
        const plain = await bakeFrame(page(), "landscape", {
            watermark: false,
        });
        const marked = await bakeFrame(page(), "landscape", {
            watermark: true,
        });
        const diff = await sharp(plain)
            .extract(middle)
            .removeAlpha()
            .raw()
            .toBuffer();
        const diffMarked = await sharp(marked)
            .extract(middle)
            .removeAlpha()
            .raw()
            .toBuffer();
        expect(diff.equals(diffMarked)).toBe(false);
        expect(Buffer.from(plain).equals(Buffer.from(marked))).toBe(false);
    });

    it("is a pure function: same input, same bytes", async () => {
        const a = await bakeFrame(page({ art: await redArt() }), "square", {
            watermark: true,
        });
        const b = await bakeFrame(page({ art: await redArt() }), "square", {
            watermark: true,
        });
        expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    });
});
