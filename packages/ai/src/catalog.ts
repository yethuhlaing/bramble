import type { ImageRate, SpeechRate } from "./cost";
import type { VideoResolution } from "./roles";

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

/**
 * The image-to-video models a Film's Shots may be moved by, in one place:
 * the candidates of the bake-off (SM15). The id is what `DEFAULT_REGISTRY`
 * binds `video.motion` to, together with one of the entry's resolutions.
 *
 * Every entry is a fal endpoint, called through fal's queue. Prices are per
 * second of clip at a resolution, hand-copied from fal's listings: an
 * observability signal, not billing truth. Read December 2026 and only
 * partly verified (each note says which); the bake-off records the bound
 * model's price on the day, and that record wins over this table.
 *
 * `lengths` are the clip lengths, in seconds, the endpoint accepts. A Shot's
 * clip is rounded up to one of them, so a wrong list costs money or a 422:
 * check it against the endpoint's schema before binding.
 */
export type VideoModelEntry = {
    /** fal endpoint id, e.g. "minimax/h3-max-turbo/image-to-video". */
    id: string;
    label: string;
    /** Clip lengths the endpoint accepts, in seconds, ascending. */
    lengths: readonly number[];
    resolutions: readonly VideoResolution[];
    price: {
        unit: "second";
        usdByResolution: Partial<Record<VideoResolution, number>>;
    };
    /**
     * Whether the endpoint makes its own soundtrack unless told not to. A
     * Film's sound is the Narration only, so it is switched off where it
     * can be (and discarded by the stitcher where it cannot).
     */
    takesAudioSwitch?: boolean;
    /**
     * How the endpoint spells a resolution. The MiniMax family takes
     * "768P"; most others take "768p".
     */
    resolutionSpelling?: "lower" | "upper";
    note: string;
};

export const VIDEO_MODELS: readonly VideoModelEntry[] = [
    {
        id: "minimax/h3-max-turbo/image-to-video",
        label: "MiniMax H3 Max Turbo",
        lengths: [6, 10],
        resolutions: ["480p", "768p"],
        price: {
            unit: "second",
            usdByResolution: { "480p": 0.025, "768p": 0.04 },
        },
        resolutionSpelling: "upper",
        note: "Cheapest candidate and the provisional binding at 480p. Endpoint id verified on fal; prices are the post-launch list prices (launch promotion was 75% off), lengths and the resolution spelling follow the Hailuo family and are unverified. The endpoint has a prompt-expansion switch: check at bake-off that expansion does not add new things to the frame.",
    },
    {
        id: "bytedance/seedance-2.6/flash/image-to-video",
        label: "Seedance 2.6 Flash",
        lengths: [4, 5, 6, 7, 8, 9, 10, 11, 12],
        resolutions: ["480p", "720p"],
        price: {
            unit: "second",
            usdByResolution: { "480p": 0.13, "720p": 0.3 },
        },
        takesAudioSwitch: true,
        note: "Unverified, check at bake-off: fal lists Seedance 2.6 and 2.5 Flash, and this id follows 2.5 Flash's pattern. Prices copied from 2.5 Flash. Makes its own audio unless switched off.",
    },
    {
        id: "fal-ai/kling-video/v4/standard/image-to-video",
        label: "Kling 4",
        lengths: [5, 10],
        resolutions: ["720p", "1080p"],
        price: {
            unit: "second",
            usdByResolution: { "720p": 0.07, "1080p": 0.14 },
        },
        takesAudioSwitch: true,
        note: "Unverified, check at bake-off: id follows fal's Kling path pattern and prices are Kling 2.6 Pro's with audio off. Strong motion; dearest of the candidates at full resolution.",
    },
];

/** The catalogue entry for a video model id, or null for one not listed here. */
export function videoModel(id: string): VideoModelEntry | null {
    return VIDEO_MODELS.find((entry) => entry.id === id) ?? null;
}
