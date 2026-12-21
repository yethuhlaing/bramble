import { describe, expect, it } from "vitest";

import { IMAGE_MODELS, imageModel } from "./catalog";
import { estimateImageCost } from "./cost";
import { falImageInput, nearestAspectRatio } from "./fal-input";
import { DEFAULT_REGISTRY } from "./roles";

/**
 * The page-art binding (SM1). The request body differs per fal endpoint, so
 * it is built from the catalogue; these tests pin that, and pin that the
 * binding stays a one-line choice: nothing here names the bound model.
 */

const SHEET = "https://cdn.example/sheet.png";

/** The three Formats' pixel sizes, as `@bramble/story` defines them. */
const FORMATS = {
    portrait: { width: 768, height: 1024 },
    landscape: { width: 1024, height: 768 },
    square: { width: 1024, height: 1024 },
} as const;

describe("falImageInput", () => {
    it("sends Nano Banana edit an aspect ratio per Format and the Character Sheet, never a pixel size", () => {
        const expected = { portrait: "3:4", landscape: "4:3", square: "1:1" };
        for (const [format, size] of Object.entries(FORMATS)) {
            const body = falImageInput("fal-ai/nano-banana/edit", {
                prompt: "a page",
                size,
                referenceImageUrls: [SHEET],
            });
            expect(body).toEqual({
                prompt: "a page",
                aspect_ratio: expected[format as keyof typeof expected],
                image_urls: [SHEET],
                num_images: 1,
            });
        }
    });

    it("sends FLUX edit a pixel size, as it always did", () => {
        const body = falImageInput("fal-ai/flux-2/edit", {
            prompt: "a page",
            size: FORMATS.portrait,
            referenceImageUrls: [SHEET],
            seed: 7,
        });
        expect(body).toEqual({
            prompt: "a page",
            image_size: { width: 768, height: 1024 },
            image_urls: [SHEET],
            seed: 7,
            num_images: 1,
        });
    });

    it("sends a model missing from the catalogue a pixel size", () => {
        const body = falImageInput("fal-ai/some-new/edit", {
            prompt: "a page",
            size: FORMATS.square,
        });
        expect(body).toMatchObject({
            image_size: { width: 1024, height: 1024 },
        });
        expect(body).not.toHaveProperty("aspect_ratio");
    });

    it("sends no size field when none is asked for", () => {
        const body = falImageInput("fal-ai/nano-banana/edit", {
            prompt: "a sheet",
        });
        expect(body).toEqual({ prompt: "a sheet", num_images: 1 });
    });

    it("picks the nearest accepted ratio for an odd size", () => {
        expect(nearestAspectRatio({ width: 1920, height: 1080 })).toBe("16:9");
        expect(nearestAspectRatio({ width: 1000, height: 1490 })).toBe("2:3");
    });
});

describe("the page-art binding", () => {
    const bound = DEFAULT_REGISTRY.image["image.bulk"].model;

    it("is a catalogue model that draws from the Character Sheet", () => {
        const entry = imageModel(bound);
        expect(entry).not.toBeNull();
        expect(entry!.editsFromReference).toBe(true);
    });

    it("costs one page at the bound model's catalogue price", () => {
        const entry = imageModel(bound)!;
        const megapixels = (768 * 1024) / 1_000_000;
        const expected =
            entry.price.unit === "image"
                ? entry.price.usd
                : entry.price.usd * megapixels;
        expect(
            estimateImageCost("image.bulk", {
                imageCount: 1,
                megapixelsEach: megapixels,
                model: bound,
            }),
        ).toBeCloseTo(expected, 10);
    });

    it("costs every catalogue model as itself, so any id can be bound", () => {
        for (const entry of IMAGE_MODELS) {
            const cost = estimateImageCost("image.bulk", {
                imageCount: 1,
                megapixelsEach: 1,
                model: entry.id,
            });
            expect(cost).toBeCloseTo(entry.price.usd, 10);
        }
    });
});
