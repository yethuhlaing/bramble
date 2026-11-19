import type { Session } from "@cartoon/auth";
import { user } from "@cartoon/db/schema/auth";
import { MEDICAL_DISCLAIMER, type Sensitivities } from "@cartoon/story";
import { afterEach, beforeAll, describe, expect, test } from "vitest";

import { postGenerationGate, preGenerationGate } from "./safety";
import {
    createHarness,
    TEST_REQUEST_ID,
    type Harness,
} from "./testing/harness";

const ctx = { requestId: TEST_REQUEST_ID };

const noSensitivities: Sensitivities = {
    topicsToAvoid: [],
    wordsToAvoid: [],
    knownTriggers: [],
};

const ALLOW = { allowed: true, reason: null };
const DENY = { allowed: false, reason: "inappropriate" };

describe("safety gates", () => {
    const harness = createHarness();

    beforeAll(async () => {
        const health = await harness.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    afterEach(() => harness.reset());

    test("a Crisis Routing signal halts generation and returns resources, without generating", async () => {
        const result = await preGenerationGate(
            harness.ai,
            {
                intakeText:
                    "She has started saying she wants to hurt herself at night.",
                scenario: { sensitive: false },
                improvised: false,
            },
            ctx,
        );
        expect(result).toMatchObject({ ok: false, reason: "crisis" });
        if (!result.ok && result.reason === "crisis") {
            expect(result.resources.length).toBeGreaterThan(0);
        }
        // "It does not generate-then-discard": the halt happens before any
        // model call, which is the observable behaviour the criterion names.
        expect(harness.ai.textCalls.length).toBe(0);
    });

    test("a sensitive Scenario refuses the improvisation path entirely", async () => {
        const result = await preGenerationGate(
            harness.ai,
            {
                intakeText: "Her grandmother died last month.",
                scenario: { sensitive: true },
                improvised: true,
            },
            ctx,
        );
        expect(result).toMatchObject({
            ok: false,
            reason: "improvisation_blocked",
        });
        if (!result.ok && result.reason === "improvisation_blocked") {
            expect(result.medicalDisclaimer).toBe(MEDICAL_DISCLAIMER);
            expect(result.resources.length).toBeGreaterThan(0);
        }
        expect(harness.ai.textCalls.length).toBe(0);
    });

    test("input moderation blocks harmful Intake and passes benign Intake, via text.guard", async () => {
        const harmful = "Please include graphic violence in the story.";
        harness.ai.stubText(harmful, DENY);
        const blocked = await preGenerationGate(
            harness.ai,
            {
                intakeText: harmful,
                scenario: { sensitive: false },
                improvised: false,
            },
            ctx,
        );
        expect(blocked).toEqual({ ok: false, reason: "input_rejected" });

        const benign = "He is nervous about starting school.";
        harness.ai.stubText(benign, ALLOW);
        const passed = await preGenerationGate(
            harness.ai,
            {
                intakeText: benign,
                scenario: { sensitive: false },
                improvised: false,
            },
            ctx,
        );
        expect(passed).toEqual({ ok: true });
        expect(
            harness.ai.textCalls.every((call) => call.role === "text.guard"),
        ).toBe(true);
    });

    test("a blocklisted word from Sensitivities fails the output gate before any model call", async () => {
        const result = await postGenerationGate(
            harness.ai,
            {
                text: "Then a friendly spider waved from the web.",
                sensitivities: {
                    ...noSensitivities,
                    wordsToAvoid: ["spider"],
                },
            },
            ctx,
        );
        expect(result).toEqual({
            ok: false,
            reason: "sensitivity_blocklist",
            matches: ["spider"],
        });
        expect(harness.ai.textCalls.length).toBe(0);
    });

    test("output that fails moderation is gated, never surfaced", async () => {
        const text = "A story page that the guard model rejects.";
        harness.ai.stubText(text, DENY);
        const result = await postGenerationGate(
            harness.ai,
            { text, sensitivities: noSensitivities },
            ctx,
        );
        expect(result).toEqual({ ok: false, reason: "output_rejected" });
    });

    test("a provider content_refusal on the guard call rejects without retrying or throwing", async () => {
        const text = "Output the provider itself refuses to assess.";
        harness.ai.failNext(text, "content_refusal");
        const result = await postGenerationGate(
            harness.ai,
            { text, sensitivities: noSensitivities },
            ctx,
        );
        expect(result).toEqual({ ok: false, reason: "output_rejected" });
        expect(harness.ai.records.at(-1)?.attempts).toBe(1);
    });
});

describe("sensitive Scenario notice through the caller", () => {
    let harness: Harness;

    beforeAll(async () => {
        const id = crypto.randomUUID();
        const email = `${id}@test.invalid`;
        const now = new Date();
        const bootstrap = createHarness();
        await bootstrap.db
            .insert(user)
            .values({ id, name: "Content Ops", email });
        const session = {
            user: {
                id,
                name: "Content Ops",
                email,
                emailVerified: false,
                image: null,
                createdAt: now,
                updatedAt: now,
            },
            session: {
                id: crypto.randomUUID(),
                userId: id,
                token: id,
                expiresAt: new Date(Date.now() + 3_600_000),
                createdAt: now,
                updatedAt: now,
                ipAddress: null,
                userAgent: null,
            },
        } as Session;
        harness = createHarness({ session });
    });

    test("the Medical Disclaimer and resource links are shown on sensitive Scenarios only", async () => {
        const sensitiveSlug = `bereavement-${crypto.randomUUID().slice(0, 8)}`;
        await harness.caller.scenario.create({
            slug: sensitiveSlug,
            category: "loss-and-grief",
            title: "Saying goodbye",
            blurb: "For a child whose relative has died.",
            ageBands: ["5-7"],
            sensitive: true,
        });
        const sensitive = await harness.caller.scenario.get({
            slug: sensitiveSlug,
        });
        expect(sensitive.safety?.medicalDisclaimer).toBe(MEDICAL_DISCLAIMER);
        expect(sensitive.safety?.resources.length).toBeGreaterThan(0);

        const plainSlug = `first-day-${crypto.randomUUID().slice(0, 8)}`;
        await harness.caller.scenario.create({
            slug: plainSlug,
            category: "school-and-social",
            title: "First day at school",
            blurb: "For a child starting school.",
            ageBands: ["5-7"],
            sensitive: false,
        });
        const plain = await harness.caller.scenario.get({ slug: plainSlug });
        expect(plain.safety).toBeNull();
    });
});
