import { createFakeStorage } from "@bramble/storage";
import { describe, expect, it } from "vitest";

import { DEFAULT_RATES } from "./cost";
import { createFakeAi } from "./fake";
import type { AiError } from "./retry";
import { NARRATION_VOICES } from "./voices";

const voice = NARRATION_VOICES[0]!.id;

describe("fake speak", () => {
    it("returns audio whose length follows the text and records the call", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        const text = "The fox curled up under the old oak tree and slept.";

        const result = await ai.speak(
            { role: "audio.narration", voice, text },
            { requestId: "req-1" },
        );

        expect(result.mimeType).toBe("audio/mpeg");
        expect(result.bytes.length).toBeGreaterThan(0);
        expect(result.durationSeconds).toBeGreaterThan(0);
        expect(ai.speechCalls).toEqual([
            { role: "audio.narration", voice, text, requestId: "req-1" },
        ]);
        expect(ai.records).toHaveLength(1);
        expect(ai.records[0]).toMatchObject({
            role: "audio.narration",
            resolvedModel: ai.resolve("audio.narration"),
            characterCount: text.length,
            estimatedCostUsd:
                text.length * DEFAULT_RATES.speech["audio.narration"].usd,
            outcome: "ok",
        });
    });

    it("is deterministic for the same text and differs for different text", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        const context = { requestId: "req-1" };

        const a = await ai.speak(
            { role: "audio.narration", voice, text: "One." },
            context,
        );
        const b = await ai.speak(
            { role: "audio.narration", voice, text: "One." },
            context,
        );
        const c = await ai.speak(
            { role: "audio.narration", voice, text: "A much longer page." },
            context,
        );

        expect(a.bytes).toEqual(b.bytes);
        expect(a.durationSeconds).toBe(b.durationSeconds);
        expect(c.durationSeconds).toBeGreaterThan(a.durationSeconds);
    });

    it("honours a stubbed result for matching text, once", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        const bytes = new Uint8Array([9, 8, 7]);
        ai.stubSpeech("oak tree", { bytes, durationSeconds: 4.5 });

        const first = await ai.speak(
            { role: "audio.narration", voice, text: "Under the oak tree." },
            { requestId: "req-1" },
        );
        const second = await ai.speak(
            { role: "audio.narration", voice, text: "Under the oak tree." },
            { requestId: "req-1" },
        );

        expect(first.bytes).toBe(bytes);
        expect(first.durationSeconds).toBe(4.5);
        expect(second.durationSeconds).not.toBe(4.5);
    });

    it("fails the next matching call with the given kind and records it", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        ai.failNext("oak", "rate_limit");

        const failure = await ai
            .speak(
                { role: "audio.narration", voice, text: "The oak." },
                { requestId: "req-1" },
            )
            .catch((error: AiError) => error);

        expect(failure).toMatchObject({ kind: "rate_limit", retryable: true });
        expect(ai.records.at(-1)).toMatchObject({
            outcome: "error",
            failureKind: "rate_limit",
            attempts: 1,
            estimatedCostUsd: 0,
        });
    });

    it("resolves the narration role and respects an override", () => {
        const defaults = createFakeAi({ storage: createFakeStorage() });
        expect(defaults.resolve("audio.narration")).toBe(
            "eleven_multilingual_v2",
        );

        const overridden = createFakeAi({
            storage: createFakeStorage(),
            modelOverrides: { "audio.narration": "eleven_flash_v2_5" },
        });
        expect(overridden.resolve("audio.narration")).toBe("eleven_flash_v2_5");
    });

    it("clears speech calls and stubs on reset", async () => {
        const ai = createFakeAi({ storage: createFakeStorage() });
        ai.stubSpeech("x", { bytes: new Uint8Array([1]), durationSeconds: 1 });
        await ai.speak(
            { role: "audio.narration", voice, text: "y" },
            { requestId: "r" },
        );

        ai.reset();

        expect(ai.speechCalls).toHaveLength(0);
        const after = await ai.speak(
            { role: "audio.narration", voice, text: "x" },
            { requestId: "r" },
        );
        expect(after.durationSeconds).not.toBe(1);
    });
});

describe("narration voices", () => {
    it("offers a short list of stock voices with Guardian-facing names", () => {
        expect(NARRATION_VOICES.length).toBeGreaterThanOrEqual(3);
        expect(NARRATION_VOICES.length).toBeLessThanOrEqual(5);
        for (const entry of NARRATION_VOICES) {
            expect(entry.id).toMatch(/^[A-Za-z0-9]{20}$/);
            expect(entry.name.length).toBeGreaterThan(0);
            expect(entry.description.length).toBeGreaterThan(0);
        }
        expect(new Set(NARRATION_VOICES.map((entry) => entry.id)).size).toBe(
            NARRATION_VOICES.length,
        );
    });
});
