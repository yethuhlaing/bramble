/**
 * Explicit, typed configuration for the jobs package.
 *
 * This package never reads `process.env` and never imports the application's
 * generated `ENV`.
 */
export type JobsConfig = {
    INNGEST_EVENT_KEY: string;
    INNGEST_SIGNING_KEY: string;
    /**
     * Ceiling on concurrent steps for a fan-out. **Configuration, not a
     * constant**: it must sit below both the provider rate limit and the
     * Inngest plan's concurrent-step allowance, and both of those change
     * without any code changing.
     */
    INNGEST_CONCURRENCY_LIMIT: number;
    /**
     * Signature verification is mandatory everywhere except local development.
     * Set to true only for `NODE_ENV === "development"`.
     */
    INNGEST_ALLOW_UNSIGNED: boolean;
};
