import { imageModel, speechModel, videoModel } from "./catalog";
import type {
    ImageRole,
    ModelRole,
    SpeechRole,
    TextRole,
    VideoResolution,
    VideoRole,
} from "./roles";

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

/** ElevenLabs bills per character of input text, whatever the audio length. */
export type SpeechRate = { unit: "character"; usd: number };

/** fal bills a clip per second of video, at a price set by its resolution. */
export type VideoRate = { unit: "second"; usd: number };

export type RateTable = {
    text: Record<TextRole, TextRate>;
    image: Record<ImageRole, ImageRate>;
    speech: Record<SpeechRole, SpeechRate>;
    video: Record<VideoRole, VideoRate>;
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
        // Nano Banana edit via fal: $0.039/image, flat whatever the size.
        // Only used for a bound model missing from the catalogue; a listed
        // one is costed at its catalogue price (`imageRateFor`).
        "image.bulk": { unit: "image", usd: 0.039 },
    },
    speech: {
        // Eleven Multilingual v2: one credit per character, at the Creator
        // plan's $22 per 100k credits. See `catalog.ts`; December 2026.
        "audio.narration": { unit: "character", usd: 0.00022 },
    },
    video: {
        // MiniMax H3 Max Turbo at 480p. Only used for a bound model or a
        // resolution missing from the catalogue (`videoRateFor`).
        "video.motion": { unit: "second", usd: 0.025 },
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

/**
 * The rate for a speech call, with the same catalogue-first rule as images:
 * a bound model listed in `catalog.ts` is costed as itself.
 */
export function speechRateFor(
    role: SpeechRole,
    model: string | undefined,
    rates: RateTable = DEFAULT_RATES,
): SpeechRate {
    const listed = model ? speechModel(model) : null;
    return listed?.price ?? rates.speech[role];
}

export function estimateSpeechCost(
    role: SpeechRole,
    usage: { characters: number; model?: string },
    rates: RateTable = DEFAULT_RATES,
): number {
    return usage.characters * speechRateFor(role, usage.model, rates).usd;
}

/**
 * The rate for a video call: the catalogue's price for the bound model at
 * the resolution asked for, with the same catalogue-first rule as images;
 * the role's rate otherwise.
 */
export function videoRateFor(
    role: VideoRole,
    model: string | undefined,
    resolution: VideoResolution,
    rates: RateTable = DEFAULT_RATES,
): VideoRate {
    const listed = model
        ? videoModel(model)?.price.usdByResolution[resolution]
        : undefined;
    return listed !== undefined
        ? { unit: "second", usd: listed }
        : rates.video[role];
}

/** A clip costs its length times the bound model's price per second. */
export function estimateVideoCost(
    role: VideoRole,
    usage: { seconds: number; model?: string; resolution: VideoResolution },
    rates: RateTable = DEFAULT_RATES,
): number {
    return (
        usage.seconds *
        videoRateFor(role, usage.model, usage.resolution, rates).usd
    );
}

export function isTextRole(role: ModelRole): role is TextRole {
    return role.startsWith("text.");
}
