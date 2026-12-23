import type { RateTable } from "./cost";
import type { RetryPolicy } from "./retry";
import type { RegistryOverrides } from "./roles";
import type { ModelCallSink } from "./types";

/**
 * Explicit, typed configuration for the ai package.
 *
 * This package never reads `process.env` and never imports the application's
 * generated `ENV`.
 */
export type AiConfig = {
    GOOGLE_GENERATIVE_AI_API_KEY: string;
    FAL_KEY: string;
    ELEVENLABS_API_KEY: string;
};

export type CreateAiOptions = {
    /**
     * Per-role model overrides, for tests. Production binds the defaults in
     * `roles.ts`; the image candidates are listed in `catalog.ts`.
     */
    modelOverrides?: RegistryOverrides;
    /** Where per-call records go. Defaults to discarding them. */
    onCall?: ModelCallSink;
    retry?: Partial<RetryPolicy>;
    rates?: RateTable;
    /** Per-attempt timeout in milliseconds. */
    timeoutMs?: number;
    /**
     * Per-attempt timeout for a video clip, submit to stored, in
     * milliseconds. Minutes, not seconds: a clip may queue before it runs.
     */
    videoTimeoutMs?: number;
};
