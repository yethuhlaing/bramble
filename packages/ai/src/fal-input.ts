import { imageModel, type ImageSizing } from "./catalog";
import type { GenerateImageInput, ImageSize } from "./types";

/**
 * The request body one fal image endpoint is sent.
 *
 * fal's endpoints do not share an input shape. The FLUX and Seedream edit
 * models take a pixel `image_size`; the Nano Banana family takes an
 * `aspect_ratio` from a fixed list and ignores a pixel size outright. The
 * catalogue records which a model takes (`sizing`), so swapping the bound
 * model in `roles.ts` changes the request with it and nothing else moves.
 *
 * A model missing from the catalogue is sent a pixel size, the convention
 * most fal image endpoints follow.
 */
export function falImageInput(
    model: string,
    input: Pick<
        GenerateImageInput,
        "prompt" | "size" | "referenceImageUrls" | "seed"
    >,
): Record<string, unknown> {
    const sizing: ImageSizing = imageModel(model)?.sizing ?? "image_size";
    return {
        prompt: input.prompt,
        ...(input.size ? sizeField(sizing, input.size) : {}),
        ...(input.referenceImageUrls?.length
            ? { image_urls: input.referenceImageUrls }
            : {}),
        ...(input.seed !== undefined ? { seed: input.seed } : {}),
        num_images: 1,
    };
}

function sizeField(
    sizing: ImageSizing,
    size: ImageSize,
): Record<string, unknown> {
    if (sizing === "aspect_ratio") {
        return { aspect_ratio: nearestAspectRatio(size) };
    }
    return { image_size: { width: size.width, height: size.height } };
}

/**
 * The ratios the Nano Banana endpoints accept, verified against fal's
 * schema for `fal-ai/nano-banana/edit` in December 2026.
 */
export const FAL_ASPECT_RATIOS = [
    "21:9",
    "16:9",
    "3:2",
    "4:3",
    "5:4",
    "1:1",
    "4:5",
    "3:4",
    "2:3",
    "9:16",
] as const;
export type FalAspectRatio = (typeof FAL_ASPECT_RATIOS)[number];

function ratioOf(aspect: FalAspectRatio): number {
    const [width, height] = aspect.split(":").map(Number);
    return width! / height!;
}

/** The accepted ratio closest to a pixel size, compared on a log scale. */
export function nearestAspectRatio(size: ImageSize): FalAspectRatio {
    const target = Math.log(size.width / size.height);
    let best: FalAspectRatio = "1:1";
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const aspect of FAL_ASPECT_RATIOS) {
        const distance = Math.abs(Math.log(ratioOf(aspect)) - target);
        if (distance < bestDistance) {
            best = aspect;
            bestDistance = distance;
        }
    }
    return best;
}
