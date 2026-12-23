import { videoModel } from "./catalog";
import { AiError } from "./retry";
import type { Registry, VideoResolution, VideoRole } from "./roles";
import type { BoundVideoModel, GenerateVideoInput } from "./types";

/**
 * What a video role is bound to, read from the registry and the catalogue.
 *
 * A model missing from the catalogue throws: the clip-length rule rounds up
 * to a length the model supports, so a model with no listed lengths cannot
 * be asked for a clip at all. A bound resolution the model does not offer
 * throws for the same reason, at the first call rather than as a 422.
 */
export function boundVideoModel(
    registry: Registry,
    role: VideoRole,
): BoundVideoModel {
    const binding = registry.video[role];
    const entry = videoModel(binding.model);
    if (!entry) {
        throw new AiError(
            "invalid_request",
            `Video model "${binding.model}" bound to ${role} is not in the video catalogue`,
        );
    }
    if (!entry.resolutions.includes(binding.resolution)) {
        throw new AiError(
            "invalid_request",
            `Video model "${binding.model}" bound to ${role} has no ${binding.resolution} resolution`,
        );
    }
    return {
        model: binding.model,
        resolution: binding.resolution,
        lengths: entry.lengths,
        resolutions: entry.resolutions,
    };
}

/**
 * Refuses a length or a resolution the bound model does not support, before
 * any request is made: fal would bill nothing for the 422, but a caller that
 * rounded a clip wrongly should hear about it here, in its own terms.
 */
export function assertSupportedClip(
    bound: BoundVideoModel,
    input: Pick<GenerateVideoInput, "seconds" | "resolution">,
): void {
    if (!bound.lengths.includes(input.seconds)) {
        throw new AiError(
            "invalid_request",
            `${bound.model} makes clips of ${bound.lengths.join(", ")} seconds, not ${input.seconds}`,
        );
    }
    if (!bound.resolutions.includes(input.resolution)) {
        throw new AiError(
            "invalid_request",
            `${bound.model} makes clips at ${bound.resolutions.join(", ")}, not ${input.resolution}`,
        );
    }
}

/**
 * The request body one fal image-to-video endpoint is sent, built per model
 * as `falImageInput` is for images: the endpoints do not share a shape.
 *
 * The Motion Note is the whole prompt; the Shot's words never reach the
 * video model. Durations go as strings, the form fal's video endpoints take
 * as an enum. A model that makes its own soundtrack is told not to.
 */
export function falVideoInput(
    model: string,
    input: Pick<
        GenerateVideoInput,
        "startImageUrl" | "motionNote" | "seconds" | "resolution"
    >,
): Record<string, unknown> {
    const entry = videoModel(model);
    return {
        image_url: input.startImageUrl,
        prompt: input.motionNote,
        duration: String(input.seconds),
        resolution: spell(input.resolution, entry?.resolutionSpelling),
        ...(entry?.takesAudioSwitch ? { generate_audio: false } : {}),
    };
}

function spell(
    resolution: VideoResolution,
    spelling: "lower" | "upper" | undefined,
): string {
    return spelling === "upper" ? resolution.toUpperCase() : resolution;
}
