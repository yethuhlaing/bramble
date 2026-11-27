import { parseStorageKey } from "@bramble/storage";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { createHarness, TEST_REQUEST_ID } from "./harness";

/**
 * # The reference test — copy this.
 *
 * This is the pattern every later test follows. Three rules make it work.
 *
 * **1. The caller is the only seam.** Tests call procedures through
 * `harness.caller`. Nothing imports a service module, and nothing calls an
 * internal function directly.
 *
 * **2. Assert on what a user would observe.** The caller's return value, the
 * database, what reached storage. A test that asserts which internal function
 * was called, or how many model calls happened, is testing the wrong thing:
 * it breaks under a refactor that left the behaviour identical, which is the
 * opposite of what a test is for.
 *
 * The exceptions below are deliberate and narrow. This file is testing the
 * platform wiring itself, so "a model call was recorded against this request
 * id" *is* the observable behaviour under test. A product test has no such
 * excuse.
 *
 * **3. The harness builds the context.** Never by hand. A hand-built context
 * drifts from this one, and the day it drifts is the day a test passes for a
 * reason that is no longer true.
 */

describe("platform wiring", () => {
    const harness = createHarness();

    beforeAll(async () => {
        // Fails loudly rather than skipping: a suite that silently skips its
        // database tests reports green while testing nothing.
        const health = await harness.caller.platform.health();
        expect(
            health.dependencies.database,
            "The test database is unreachable. Run `pnpm test:db:up` first.",
        ).toBe(true);
    });

    afterEach(() => {
        harness.reset();
    });

    it("reaches every service through the context", async () => {
        const result = await harness.caller.platform.selfTest({
            subject: "a lighthouse",
        });

        // What a caller observes.
        expect(result.requestId).toBe(TEST_REQUEST_ID);
        expect(result.headline).toBeTypeOf("string");
        expect(["calm", "bright", "stormy"]).toContain(result.mood);
        expect(result.jobPublished).toBe(true);
        expect(result.rateLimitDegraded).toBe(false);

        // The image is a storage key, never a provider URL. The bytes are really
        // in storage; the key really parses back to where it was asked to go.
        expect(result.imageKey).not.toMatch(/^https?:/);
        expect(harness.storage.keys("public")).toContain(result.imageKey);
        expect(parseStorageKey(result.imageKey)).toMatchObject({
            entityType: "platform",
            tenantId: "self-test",
            entityId: TEST_REQUEST_ID,
            purpose: "probe",
        });
    });

    it("reports each dependency separately", async () => {
        harness.cache.setUnreachable(true);

        const health = await harness.caller.platform.health();

        // One unreachable vendor does not mask the others.
        expect(health.dependencies).toMatchObject({
            database: true,
            cache: false,
            storage: true,
        });
        expect(health.ok).toBe(false);

        harness.cache.setUnreachable(false);
    });

    it("enforces the rate limit, then fails open when the cache is gone", async () => {
        // Five calls are allowed per minute; the sixth is not.
        for (let call = 0; call < 5; call += 1) {
            await harness.caller.platform.selfTest({ subject: `call ${call}` });
        }

        await expect(
            harness.caller.platform.selfTest({ subject: "one too many" }),
        ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });

        // A cache outage must not become a full outage: the operation proceeds
        // to completion, and the degradation is reported rather than swallowed.
        harness.cache.setUnreachable(true);
        const degraded = await harness.caller.platform.selfTest({
            subject: "cache is down",
            idempotent: false,
        });
        expect(degraded.rateLimitDegraded).toBe(true);
        expect(degraded.imageKey).toBeTruthy();
        expect(
            harness.cache.warnings.map((warning) => warning.operation),
        ).toContain("rateLimit");
    });

    it("does not let an idempotency claim fail open", async () => {
        harness.cache.setUnreachable(true);

        // Every other cache operation degrades to a miss or a no-op. This one
        // surfaces, because a claim that defaulted to "yours" during an outage
        // would let duplicate expensive work through — minutes of model calls,
        // charged twice. The caller can retry; the duplicate cannot be undone.
        await expect(
            harness.caller.platform.selfTest({
                subject: "claim during an outage",
            }),
        ).rejects.toThrow(/unreachable/);

        expect(harness.jobs.published).toHaveLength(0);
    });

    it("honours a caller-supplied idempotency key", async () => {
        const first = await harness.caller.platform.selfTest({
            subject: "once",
        });
        expect(first.jobPublished).toBe(true);

        // The self-test publishes under the request id, which the harness pins —
        // so the second call is the same submission and must be a no-op.
        const second = await harness.caller.platform.selfTest({
            subject: "again",
        });
        expect(second.jobPublished).toBe(false);

        expect(harness.jobs.published).toHaveLength(1);
        expect(harness.jobs.suppressed).toHaveLength(1);
    });

    it("carries one request identifier from the action to its job and its model calls", async () => {
        await harness.caller.platform.selfTest({ subject: "traceable" });

        // This is the property the whole observability story rests on: one
        // identifier links a user action to its background work and its provider
        // calls.
        expect(harness.jobs.published[0]?.data.requestId).toBe(TEST_REQUEST_ID);
        expect(harness.ai.records).not.toHaveLength(0);
        for (const record of harness.ai.records) {
            expect(record.requestId).toBe(TEST_REQUEST_ID);
        }
    });

    it("resolves model roles, respecting environment overrides", async () => {
        const { createFakeAi } = await import("@bramble/ai");
        const { createFakeStorage } = await import("@bramble/storage");
        const { overridesFromEnv } = await import("@bramble/ai");

        const defaults = createFakeAi({ storage: createFakeStorage() });
        expect(defaults.resolve("text.quality")).toBe("gemini-2.5-pro");

        // A model changes without a deploy.
        const overridden = createFakeAi({
            storage: createFakeStorage(),
            modelOverrides: overridesFromEnv({
                AI_MODEL_TEXT_QUALITY: "gemini-next",
            }),
        });
        expect(overridden.resolve("text.quality")).toBe("gemini-next");
        // An unset override leaves the registry default alone.
        expect(overridden.resolve("image.bulk")).toBe("fal-ai/flux-2/lora/edit");
    });

    it("rejects an event payload that does not match its registered schema", async () => {
        await expect(
            harness.jobs.publish(
                "platform/progress.demo",
                // `steps` is capped at 20 in the registry.
                { jobId: "job-1", steps: 999 },
                { requestId: TEST_REQUEST_ID },
            ),
        ).rejects.toThrow(/registered schema/);
    });

    it("round-trips storage keys", async () => {
        const put = await harness.storage.put(
            "private",
            {
                entityType: "book",
                tenantId: "child-1",
                entityId: "book-1",
                purpose: "pdf",
            },
            "pdf",
            new TextEncoder().encode("%PDF-1.7 fake"),
            { contentType: "application/pdf" },
        );

        expect(parseStorageKey(put.key)).toMatchObject({
            entityType: "book",
            tenantId: "child-1",
            entityId: "book-1",
            purpose: "pdf",
            extension: "pdf",
        });

        // Regeneration writes a new key; it never overwrites an existing one.
        const regenerated = await harness.storage.put(
            "private",
            {
                entityType: "book",
                tenantId: "child-1",
                entityId: "book-1",
                purpose: "pdf",
            },
            "pdf",
            new TextEncoder().encode("%PDF-1.7 different"),
            { contentType: "application/pdf" },
        );

        expect(regenerated.key).not.toBe(put.key);
        expect(harness.storage.keys("private")).toHaveLength(2);

        // The private bucket is reachable only by a short-lived signed URL.
        const url = await harness.storage.signedUrl("private", put.key, 300);
        expect(url).toContain("expires=300");
    });
});
