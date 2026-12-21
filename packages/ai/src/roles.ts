/**
 * Model roles.
 *
 * Callers select a role, never a model identifier. Swapping a model is then a
 * registry edit or an environment override, not a change at every call site.
 */

export const TEXT_ROLES = ["text.bulk", "text.quality", "text.guard"] as const;
export const IMAGE_ROLES = ["image.reference", "image.bulk"] as const;
export const SPEECH_ROLES = ["audio.narration"] as const;

export type TextRole = (typeof TEXT_ROLES)[number];
export type ImageRole = (typeof IMAGE_ROLES)[number];
export type SpeechRole = (typeof SPEECH_ROLES)[number];
export type ModelRole = TextRole | ImageRole | SpeechRole;

export type TextBinding = {
    provider: "google";
    /** Provider-side model identifier. */
    model: string;
};

export type ImageBinding = {
    provider: "fal";
    /** fal endpoint identifier, e.g. "fal-ai/flux-2/edit". */
    model: string;
};

export type SpeechBinding = {
    provider: "elevenlabs";
    /** ElevenLabs model identifier, e.g. "eleven_multilingual_v2". */
    model: string;
};

export type Registry = {
    text: Record<TextRole, TextBinding>;
    image: Record<ImageRole, ImageBinding>;
    speech: Record<SpeechRole, SpeechBinding>;
};

/**
 * Default role bindings.
 *
 * Image models are chosen from `catalog.ts`, which lists every candidate
 * with its price and how well it keeps text out of the picture. To switch,
 * change the id here to any id listed there; nothing else needs to move.
 *
 * Google's Imagen family is retired (shutdown August 2026) and is referenced
 * nowhere here.
 */
export const DEFAULT_REGISTRY: Registry = {
    text: {
        "text.bulk": { provider: "google", model: "gemini-3.8-flash" },
        "text.quality": { provider: "google", model: "gemini-2.5-pro" },
        "text.guard": { provider: "google", model: "gemini-3.5-flash-lite" },
    },
    image: {
        // One per Profile: the likeness every page is drawn from, so the
        // best model is worth its price here.
        "image.reference": { provider: "fal", model: "fal-ai/nano-banana-pro" },
        // One per page, and the Cover. Nano Banana edit: the same price per
        // page as FLUX dev, and rated high in the catalogue for keeping
        // lettering out of the picture and for holding the reference
        // character. Any image id in the catalogue can go here.
        "image.bulk": { provider: "fal", model: "fal-ai/nano-banana/edit" },
    },
    speech: {
        // One per Page of a Film, in a stock Voice (FM3). ElevenLabs because
        // a Guardian's own voice (E8.2) is its core product. See the speech
        // catalogue before changing: the cheaper models trade naturalness
        // for latency a batch job does not need.
        "audio.narration": {
            provider: "elevenlabs",
            model: "eleven_multilingual_v2",
        },
    },
};

/**
 * Per-role model overrides, for tests and fakes that need a different
 * binding without touching `DEFAULT_REGISTRY`. Production runs the defaults.
 *
 * Only the model identifier is overridable; the provider is not, because a
 * provider change needs a client and is not a configuration-sized decision.
 */
export type RegistryOverrides = Partial<Record<ModelRole, string>>;

export function resolveRegistry(overrides: RegistryOverrides = {}): Registry {
    const resolved: Registry = {
        text: { ...DEFAULT_REGISTRY.text },
        image: { ...DEFAULT_REGISTRY.image },
        speech: { ...DEFAULT_REGISTRY.speech },
    };

    for (const role of TEXT_ROLES) {
        const override = overrides[role];
        if (override)
            resolved.text[role] = { ...resolved.text[role], model: override };
    }
    for (const role of IMAGE_ROLES) {
        const override = overrides[role];
        if (override)
            resolved.image[role] = { ...resolved.image[role], model: override };
    }
    for (const role of SPEECH_ROLES) {
        const override = overrides[role];
        if (override)
            resolved.speech[role] = {
                ...resolved.speech[role],
                model: override,
            };
    }

    return resolved;
}
