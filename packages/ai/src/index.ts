export type { AiConfig, CreateAiOptions } from "./config";
export {
    IMAGE_MODELS,
    imageModel,
    type ImageModelEntry,
} from "./catalog";
export { createAi } from "./create";
export { createFakeAi, type FakeAi, type FakeAiOptions } from "./fake";
export {
    DEFAULT_RATES,
    estimateImageCost,
    estimateTextCost,
    isTextRole,
    type ImageRate,
    type RateTable,
    type TextRate,
} from "./cost";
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
    TEXT_ROLES,
    resolveRegistry,
    type ImageBinding,
    type ImageRole,
    type ModelRole,
    type Registry,
    type RegistryOverrides,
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
    TextAi,
    TextStreamEvent,
} from "./types";
