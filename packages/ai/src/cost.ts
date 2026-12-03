import { imageModel } from "./catalog";
import type { ImageRole, ModelRole, TextRole } from "./roles";

/**
 * Hand-updated rate table.
 *
 * This is an **observability signal, not billing truth**. It exists so a
 * runaway prompt shows up as a cost spike in the same place as its latency,
 * not so anyone can reconcile an invoice against it. Provider pricing moves;
 * when it does, edit this table and note the date.
 *
 * Verified against provider pricing pages, November 2026.
 */

export type TextRate = {
    /** USD per million input tokens. */
    inputPerMillion: number;
    /** USD per million output tokens. */
    outputPerMillion: number;
};

export type ImageRate =
    { unit: "image"; usd: number } | { unit: "megapixel"; usd: number };

export type RateTable = {
    text: Record<TextRole, TextRate>;
    image: Record<ImageRole, ImageRate>;
};

export const DEFAULT_RATES: RateTable = {
    text: {
        // Gemini Flash tier.
        "text.bulk": { inputPerMillion: 0.3, outputPerMillion: 2.5 },
        // Gemini Pro tier.
        "text.quality": { inputPerMillion: 1.25, outputPerMillion: 10 },
        // Cheapest available tier.
        "text.guard": { inputPerMillion: 0.1, outputPerMillion: 0.4 },
    },
    image: {
        // Nano Banana Pro via fal: $0.15/image, doubled at 4K.
        "image.reference": { unit: "image", usd: 0.15 },
        // FLUX.2 [dev] LoRA edit via fal: $0.021/megapixel, charged on input
        // and output megapixels both; this counts output only.
        "image.bulk": { unit: "megapixel", usd: 0.021 },
    },
};

export function estimateTextCost(
    role: TextRole,
    usage: { inputTokens: number; outputTokens: number },
    rates: RateTable = DEFAULT_RATES,
): number {
    const rate = rates.text[role];
    return (
        (usage.inputTokens / 1_000_000) * rate.inputPerMillion +
        (usage.outputTokens / 1_000_000) * rate.outputPerMillion
    );
}

/**
 * The rate for an image call: the catalogue's price for the bound model
 * when it is listed there, so an environment override is costed as itself
 * rather than as the role's default; the role's rate otherwise.
 */
export function imageRateFor(
    role: ImageRole,
    model: string | undefined,
    rates: RateTable = DEFAULT_RATES,
): ImageRate {
    const listed = model ? imageModel(model) : null;
    return listed?.price ?? rates.image[role];
}

export function estimateImageCost(
    role: ImageRole,
    usage: { imageCount: number; megapixelsEach?: number; model?: string },
    rates: RateTable = DEFAULT_RATES,
): number {
    const rate = imageRateFor(role, usage.model, rates);
    if (rate.unit === "image") return usage.imageCount * rate.usd;
    return usage.imageCount * (usage.megapixelsEach ?? 1) * rate.usd;
}

export function isTextRole(role: ModelRole): role is TextRole {
    return role.startsWith("text.");
}
