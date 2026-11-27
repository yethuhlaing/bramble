/**
 * Model roles.
 *
 * Callers select a role, never a model identifier. Swapping a model is then a
 * registry edit or an environment override, not a change at every call site.
 */

export const TEXT_ROLES = ["text.bulk", "text.quality", "text.guard"] as const;
export const IMAGE_ROLES = ["image.reference", "image.bulk"] as const;

export type TextRole = (typeof TEXT_ROLES)[number];
export type ImageRole = (typeof IMAGE_ROLES)[number];
export type ModelRole = TextRole | ImageRole;

export type TextBinding = {
    provider: "google";
    /** Provider-side model identifier. */
    model: string;
};

export type ImageBinding = {
    provider: "fal";
    /** fal endpoint identifier, e.g. "fal-ai/flux-2/lora/edit". */
    model: string;
};

export type Registry = {
    text: Record<TextRole, TextBinding>;
    image: Record<ImageRole, ImageBinding>;
};

/**
 * Default role bindings.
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
        "image.reference": { provider: "fal", model: "fal-ai/nano-banana-pro" },
        "image.bulk": { provider: "fal", model: "fal-ai/flux-2/lora/edit" },
    },
};

/**
 * Per-role model overrides, so a model changes without a deploy. The owning
 * application reads these from the environment and passes them in.
 *
 * Only the model identifier is overridable; the provider is not, because a
 * provider change needs a client and is not a configuration-sized decision.
 */
export type RegistryOverrides = Partial<Record<ModelRole, string>>;

export function resolveRegistry(overrides: RegistryOverrides = {}): Registry {
    const resolved: Registry = {
        text: { ...DEFAULT_REGISTRY.text },
        image: { ...DEFAULT_REGISTRY.image },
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

    return resolved;
}

/**
 * Parses role overrides out of a flat environment-shaped record. Keys look
 * like `AI_MODEL_TEXT_QUALITY`; unrecognised keys are ignored.
 */
export function overridesFromEnv(
    env: Record<string, string | undefined>,
): RegistryOverrides {
    const overrides: RegistryOverrides = {};
    for (const role of [...TEXT_ROLES, ...IMAGE_ROLES]) {
        const name = `AI_MODEL_${role.toUpperCase().replace(/\./g, "_")}`;
        const value = env[name];
        if (value && value.length > 0) overrides[role] = value;
    }
    return overrides;
}
