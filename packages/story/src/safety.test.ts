import { describe, expect, test } from "vitest";

import {
    detectCrisis,
    findSensitivityViolations,
    type Sensitivities,
} from "./safety";

const sensitivities: Sensitivities = {
    topicsToAvoid: ["moving house"],
    wordsToAvoid: ["spider"],
    knownTriggers: ["loud noises"],
};

describe("sensitivities blocklist", () => {
    test("a blocklisted word, topic or trigger in output is found; clean text is not", () => {
        expect(
            findSensitivityViolations(
                "Milo met a big Spider under the stairs.",
                sensitivities,
            ),
        ).toEqual(["spider"]);
        // Multi-word topics and triggers match as phrases, case-insensitively.
        expect(
            findSensitivityViolations(
                "They were Moving House, and the LOUD NOISES scared her.",
                sensitivities,
            ),
        ).toEqual(["moving house", "loud noises"]);
        // Whole words only: "spiderweb" is not "spider".
        expect(
            findSensitivityViolations(
                "A dusty spiderweb pattern on the quilt.",
                sensitivities,
            ),
        ).toEqual([]);
        expect(
            findSensitivityViolations("A calm bedtime story.", sensitivities),
        ).toEqual([]);
    });
});

describe("crisis routing", () => {
    test("abuse or self-harm signals in Intake return crisis resources; benign Intake does not", () => {
        const result = detectCrisis(
            "She said she wants to hurt herself when it gets dark.",
        );
        expect(result.crisis).toBe(true);
        if (result.crisis) {
            expect(result.signals.length).toBeGreaterThan(0);
            expect(result.resources.length).toBeGreaterThan(0);
            for (const resource of result.resources) {
                expect(resource.name).toBeTruthy();
                expect(resource.description).toBeTruthy();
            }
        }
        expect(
            detectCrisis("He is nervous about his first day at school."),
        ).toEqual({ crisis: false });
    });
});
