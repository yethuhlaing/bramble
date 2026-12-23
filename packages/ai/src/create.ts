import type { Storage } from "@bramble/storage";

import type { AiConfig, CreateAiOptions } from "./config";
import { DEFAULT_RATES } from "./cost";
import { createImageAi } from "./image";
import { DEFAULT_RETRY_POLICY } from "./retry";
import { resolveRegistry, type ModelRole } from "./roles";
import { createSpeechAi } from "./speech";
import { createTextAi } from "./text";
import { createVideoAi } from "./video";
import type { Ai } from "./types";

/** Per-attempt ceiling. Image generation is slow; text is not. */
const DEFAULT_TIMEOUT_MS = 120_000;

/**
 * Builds the `Ai` facade.
 *
 * Takes an already-constructed `Storage`: image and video generation write
 * their output there before returning, so the dependency is structural
 * rather than incidental. Speech returns bytes instead; its caller owns where a
 * Narration is kept.
 */
export function createAi(
    config: AiConfig,
    storage: Storage,
    options: CreateAiOptions = {},
): Ai {
    const registry = resolveRegistry(options.modelOverrides);
    const rates = options.rates ?? DEFAULT_RATES;
    const retry = { ...DEFAULT_RETRY_POLICY, ...options.retry };
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const onCall = options.onCall ?? (() => {});

    const shared = { config, registry, rates, retry, timeoutMs, onCall };

    return {
        text: createTextAi(shared),
        image: createImageAi({ ...shared, storage }),
        // Not `shared`: a clip's ceiling is minutes, not the image ceiling.
        video: createVideoAi({
            config,
            registry,
            rates,
            retry,
            onCall,
            storage,
            timeoutMs: options.videoTimeoutMs,
        }),
        ...createSpeechAi(shared),
        resolve(role: ModelRole): string {
            if (role.startsWith("text."))
                return registry.text[role as keyof typeof registry.text].model;
            if (role.startsWith("image."))
                return registry.image[role as keyof typeof registry.image]
                    .model;
            if (role.startsWith("video."))
                return registry.video[role as keyof typeof registry.video]
                    .model;
            return registry.speech[role as keyof typeof registry.speech].model;
        },
    };
}
