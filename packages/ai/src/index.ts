export type { AiConfig, CreateAiOptions } from "./config";
export {
    IMAGE_MODELS,
    SPEECH_MODELS,
    imageModel,
    speechModel,
    type ImageModelEntry,
    type ImageSizing,
    type SpeechModelEntry,
} from "./catalog";
export { createAi } from "./create";
export {
    FAL_ASPECT_RATIOS,
    falImageInput,
    nearestAspectRatio,
    type FalAspectRatio,
} from "./fal-input";
export {
    createFakeAi,
    type FakeAi,
    type FakeAiOptions,
    type FakeImageCall,
    type FakeSpeechCall,
    type FakeTextCall,
} from "./fake";
export {
    DEFAULT_RATES,
    estimateImageCost,
    estimateSpeechCost,
    estimateTextCost,
    imageRateFor,
    isTextRole,
    speechRateFor,
    type ImageRate,
    type RateTable,
    type SpeechRate,
    type TextRate,
} from "./cost";
export {
    AI_CONCURRENCY,
    JOB_CONCURRENCY_LIMIT,
    type AiConcurrency,
} from "./limits";
export { mp3DurationSeconds } from "./mp3";
export {
    AiError,
    AiParseError,
    DEFAULT_RETRY_POLICY,
    backoffDelayMs,
    classify,
    withRetry,
    type FailureKind,
    type RetryPolicy,
} from "./retry";
export {
    DEFAULT_REGISTRY,
    IMAGE_ROLES,
    SPEECH_ROLES,
    TEXT_ROLES,
    resolveRegistry,
    type ImageBinding,
    type ImageRole,
    type ModelRole,
    type Registry,
    type RegistryOverrides,
    type SpeechBinding,
    type SpeechRole,
    type TextBinding,
    type TextRole,
} from "./roles";
export type {
    Ai,
    CallContext,
    GenerateImageInput,
    GenerateImageResult,
    GenerateTextInput,
    GenerateTextResult,
    ImageAi,
    ImageSize,
    ModelCallRecord,
    ModelCallSink,
    SpeakInput,
    SpeakResult,
    SpeechAi,
    TextAi,
    TextStreamEvent,
} from "./types";
export {
    NARRATION_VOICES,
    narrationVoice,
    type NarrationVoice,
} from "./voices";
