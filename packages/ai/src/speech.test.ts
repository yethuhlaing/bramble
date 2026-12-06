import { describe, expect, it } from "vitest";

import { DEFAULT_RATES } from "./cost";
import { DEFAULT_RETRY_POLICY, type AiError } from "./retry";
import { resolveRegistry } from "./roles";
import { createSpeechAi } from "./speech";
import type { ModelCallRecord } from "./types";

/** Ten CBR frames of silence-shaped MP3: 11520 samples at 44.1 kHz. */
function mp3Bytes(frames = 10): Uint8Array {
    const frame = [0xff, 0xfb, 0x90, 0x00, ...new Array<number>(413).fill(0)];
    return new Uint8Array(Array.from({ length: frames }, () => frame).flat());
}

type Call = { url: string; init: RequestInit };

/** A fetch that records what it was asked and answers from a script. */
function scriptedFetch(script: Array<() => Response>) {
    const calls: Call[] = [];
    const fetchImpl = (async (
        input: string | URL | Request,
        init?: RequestInit,
    ) => {
        calls.push({ url: String(input), init: init ?? {} });
        const next = script.shift();
        if (!next) throw new Error("scriptedFetch: no response scripted");
        return next();
    }) as typeof fetch;
    return { calls, fetch: fetchImpl };
}

function audioResponse(frames = 10): Response {
    return new Response(mp3Bytes(frames), {
        status: 200,
        headers: { "content-type": "audio/mpeg" },
    });
}

function makeSpeechAi(
    fetchImpl: typeof fetch,
    overrides: { maxAttempts?: number } = {},
) {
    const records: ModelCallRecord[] = [];
    const ai = createSpeechAi({
        config: {
            GOOGLE_GENERATIVE_AI_API_KEY: "unused",
            FAL_KEY: "unused",
            ELEVENLABS_API_KEY: "xi-test-key",
        },
        registry: resolveRegistry(),
        rates: DEFAULT_RATES,
        retry: { ...DEFAULT_RETRY_POLICY, ...overrides },
        timeoutMs: 5_000,
        onCall: (record) => records.push(record),
        hooks: { sleep: async () => {}, random: () => 0 },
        fetch: fetchImpl,
    });
    return { ai, records };
}

describe("speak", () => {
    it("reads the text in the chosen voice with the role's bound model", async () => {
        const { calls, fetch } = scriptedFetch([() => audioResponse()]);
        const { ai, records } = makeSpeechAi(fetch);

        const result = await ai.speak(
            {
                role: "audio.narration",
                voice: "21m00Tcm4TlvDq8ikWAM",
                text: "Once upon a time.",
            },
            { requestId: "req-1" },
        );

        expect(calls[0]?.url).toContain(
            "/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM",
        );
        expect(
            (calls[0]?.init.headers as Record<string, string>)["xi-api-key"],
        ).toBe("xi-test-key");
        const body = JSON.parse(String(calls[0]?.init.body)) as {
            text: string;
            model_id: string;
        };
        expect(body.text).toBe("Once upon a time.");
        expect(body.model_id).toBe(
            resolveRegistry().speech["audio.narration"].model,
        );

        expect(result.mimeType).toBe("audio/mpeg");
        expect(result.bytes).toEqual(mp3Bytes());
        expect(result.durationSeconds).toBeCloseTo(11520 / 44100, 5);
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({
            requestId: "req-1",
            role: "audio.narration",
            resolvedModel: body.model_id,
            characterCount: "Once upon a time.".length,
            attempts: 1,
            outcome: "ok",
        });
        // Priced per character: 17 characters at the role's list rate.
        expect(records[0]?.estimatedCostUsd).toBeCloseTo(
            17 * DEFAULT_RATES.speech["audio.narration"].usd,
            10,
        );
    });

    it("retries a server error and reports the attempts it took", async () => {
        const { fetch } = scriptedFetch([
            () =>
                new Response(JSON.stringify({ detail: "upstream hiccup" }), {
                    status: 502,
                }),
            () => audioResponse(),
        ]);
        const { ai, records } = makeSpeechAi(fetch);

        const result = await ai.speak(
            { role: "audio.narration", voice: "v", text: "Hello" },
            { requestId: "req-2" },
        );

        expect(result.durationSeconds).toBeGreaterThan(0);
        expect(records).toHaveLength(1);
        expect(records[0]).toMatchObject({ attempts: 2, outcome: "ok" });
    });

    it("surfaces a rejected key at once, with ElevenLabs' own sentence", async () => {
        const { calls, fetch } = scriptedFetch([
            () =>
                new Response(
                    JSON.stringify({
                        detail: {
                            status: "invalid_api_key",
                            message: "Invalid API key",
                        },
                    }),
                    { status: 401 },
                ),
        ]);
        const { ai, records } = makeSpeechAi(fetch);

        const failure = await ai
            .speak(
                { role: "audio.narration", voice: "v", text: "Hello" },
                { requestId: "req-3" },
            )
            .catch((error: AiError) => error);

        expect(failure).toMatchObject({
            kind: "auth",
            retryable: false,
            status: 401,
        });
        expect((failure as AiError).message).toContain("Invalid API key");
        expect(calls).toHaveLength(1);
        expect(records[0]).toMatchObject({
            outcome: "error",
            failureKind: "auth",
            attempts: 1,
            estimatedCostUsd: 0,
        });
    });

    it("stops when the caller aborts", async () => {
        const controller = new AbortController();
        const { fetch } = scriptedFetch([
            () => {
                controller.abort();
                throw Object.assign(new Error("This operation was aborted"), {
                    name: "AbortError",
                });
            },
        ]);
        const { ai } = makeSpeechAi(fetch, { maxAttempts: 1 });

        const failure = await ai
            .speak(
                { role: "audio.narration", voice: "v", text: "Hello" },
                { requestId: "req-4", signal: controller.signal },
            )
            .catch((error: AiError) => error);

        expect(failure).toMatchObject({ kind: "timeout" });
    });
});
