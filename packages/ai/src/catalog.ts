import type { ImageRate, SpeechRate } from "./cost";

/**
 * The image models this product may draw with, in one place.
 *
 * Every entry is a fal.ai endpoint: the id is what `DEFAULT_REGISTRY` in
 * `roles.ts` binds a role to, the price is what the cost estimate uses when
 * that model is bound, and the note is what you need to know before
 * switching. Change a model by editing the id in `roles.ts`; nothing else
 * needs to move.
 *
 * Prices are fal's list prices, hand-copied — an observability signal, not
 * billing truth (see `cost.ts`). Verified December 2026; re-check at
 * https://fal.ai/models before trusting a number for a budget.
 *
 * `obeysNoText`: how reliably the model honours "no lettering anywhere".
 * The illustrator prompt forbids text on every page, but diffusion models
 * vary a lot in listening, and the garbled lettering that reaches a page
 * comes from the model ignoring it, not from the prompt.
 */
/**
 * How an endpoint is told the picture's shape: a pixel `image_size`, or an
 * `aspect_ratio` from fal's fixed list. See `fal-input.ts`.
 */
export type ImageSizing = "image_size" | "aspect_ratio";

export type ImageModelEntry = {
    /** fal endpoint id, e.g. "fal-ai/flux-2/edit". */
    id: string;
    label: string;
    /** Whether it takes `image_urls` (the Character Sheet reference). */
    editsFromReference: boolean;
    /** Which size field the endpoint accepts. Endpoints do not share one. */
    sizing: ImageSizing;
    price: ImageRate;
    /** Rough cost of one portrait page (768×1024 ≈ 0.8 MP), USD. */
    approxPerPageUsd: number;
    /** low / medium / high: how well "no text in the picture" is honoured. */
    obeysNoText: "low" | "medium" | "high";
    note: string;
};

export const IMAGE_MODELS: readonly ImageModelEntry[] = [
    {
        id: "fal-ai/flux-2/edit",
        label: "FLUX.2 [dev] edit",
        editsFromReference: true,
        sizing: "image_size",
        price: { unit: "megapixel", usd: 0.021 },
        approxPerPageUsd: 0.04,
        obeysNoText: "low",
        note: "Cheapest. Charged on input AND output megapixels (the reference image counts), so a page is roughly 2× the output rate. Often paints lettering into books, signs and clothing despite the prompt.",
    },
    {
        id: "fal-ai/flux-2-pro/edit",
        label: "FLUX.2 [pro] edit",
        editsFromReference: true,
        sizing: "image_size",
        price: { unit: "megapixel", usd: 0.03 },
        approxPerPageUsd: 0.06,
        obeysNoText: "medium",
        note: "Same family, better prompt adherence and cleaner line work. Still prone to stray text in busy scenes.",
    },
    {
        id: "fal-ai/nano-banana/edit",
        label: "Nano Banana (Gemini 2.5 Flash Image) edit",
        editsFromReference: true,
        sizing: "aspect_ratio",
        price: { unit: "image", usd: 0.039 },
        approxPerPageUsd: 0.039,
        obeysNoText: "high",
        note: "Flat per-image price regardless of size. Strong at keeping a reference character consistent and at honouring negative instructions like no-text. Slower than FLUX dev. Takes an aspect ratio, not a pixel size. The page model (`image.bulk`).",
    },
    {
        id: "fal-ai/nano-banana-pro",
        label: "Nano Banana Pro",
        editsFromReference: true,
        sizing: "aspect_ratio",
        price: { unit: "image", usd: 0.15 },
        approxPerPageUsd: 0.15,
        obeysNoText: "high",
        note: "Priciest, ~4× Nano Banana; doubles again at 4K. Best likeness and instruction following. Already the Character Sheet (`image.reference`) model, where one image per profile is worth it.",
    },
    {
        id: "fal-ai/bytedance/seedream/v4/edit",
        label: "Seedream 4 edit",
        editsFromReference: true,
        sizing: "image_size",
        price: { unit: "image", usd: 0.03 },
        approxPerPageUsd: 0.03,
        obeysNoText: "medium",
        note: "Cheap flat price, good colour and composition. Reference likeness is weaker than the Banana models.",
    },
];

/** The catalogue entry for a model id, or null for one not listed here. */
export function imageModel(id: string): ImageModelEntry | null {
    return IMAGE_MODELS.find((entry) => entry.id === id) ?? null;
}

/**
 * The speech models a Film may be narrated with, in one place.
 *
 * Every entry is an ElevenLabs model id. ElevenLabs sells credits, one per
 * character of input text for its flagship models and half for the fast
 * ones; the price here is per character at the Creator plan's $22 per
 * 100k credits, hand-copied. An observability signal, not billing truth.
 * Verified December 2026; re-check at https://elevenlabs.io/pricing and
 * https://elevenlabs.io/docs/models before trusting a number for a budget.
 */
export type SpeechModelEntry = {
    /** ElevenLabs model id, e.g. "eleven_multilingual_v2". */
    id: string;
    label: string;
    price: SpeechRate;
    /** Rough cost of one Page's Narration (~250 characters), USD. */
    approxPerPageUsd: number;
    note: string;
};

export const SPEECH_MODELS: readonly SpeechModelEntry[] = [
    {
        id: "eleven_multilingual_v2",
        label: "Eleven Multilingual v2",
        price: { unit: "character", usd: 0.00022 },
        approxPerPageUsd: 0.055,
        note: "The stable, most natural model. One credit per character. Slowest of the three, which a batch job does not mind.",
    },
    {
        id: "eleven_flash_v2_5",
        label: "Eleven Flash v2.5",
        price: { unit: "character", usd: 0.00011 },
        approxPerPageUsd: 0.028,
        note: "Half price, ~75 ms latency, built for conversational agents. Flatter delivery than Multilingual v2 on long read-aloud passages.",
    },
    {
        id: "eleven_v3",
        label: "Eleven v3",
        price: { unit: "character", usd: 0.00022 },
        approxPerPageUsd: 0.055,
        note: "Most expressive, understands inline audio tags. Output varies more between runs than Multilingual v2, which matters for a Narration generated once and kept.",
    },
];

/** The catalogue entry for a speech model id, or null for one not listed here. */
export function speechModel(id: string): SpeechModelEntry | null {
    return SPEECH_MODELS.find((entry) => entry.id === id) ?? null;
}
