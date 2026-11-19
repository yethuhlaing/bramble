import { z } from "zod";

/**
 * Safety predicates (S14). Pure and deterministic: no IO, no vendor imports.
 *
 * These are the rules; the gates that apply them around generation live in
 * `packages/api/src/safety.ts` (for the engine, S4) because applying input and
 * output moderation needs the `ai` interface. Everything decidable without a
 * model call is decided here.
 */

/**
 * A Profile Version's Sensitivities (S1 owns the table; this is the shape the
 * gates consume). All three lists are hard blocklists at generation time.
 */
export const sensitivitiesSchema = z.object({
    topicsToAvoid: z.array(z.string().min(1)),
    wordsToAvoid: z.array(z.string().min(1)),
    knownTriggers: z.array(z.string().min(1)),
});
export type Sensitivities = z.infer<typeof sensitivitiesSchema>;

function escapeRegExp(term: string): string {
    return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Returns every Sensitivities term (topic, word or trigger) present in the
 * text, lowercased and deduplicated. Matching is case-insensitive, on whole
 * words, and multi-word terms match as phrases across any whitespace.
 * A non-empty result is a hard block: the output must never be surfaced.
 */
export function findSensitivityViolations(
    text: string,
    sensitivities: Sensitivities,
): string[] {
    const terms = [
        ...sensitivities.topicsToAvoid,
        ...sensitivities.wordsToAvoid,
        ...sensitivities.knownTriggers,
    ];
    const found = new Set<string>();
    for (const term of terms) {
        const normalised = term.trim().toLowerCase();
        if (!normalised) continue;
        const phrase = normalised.split(/\s+/).map(escapeRegExp).join("\\s+");
        const pattern = new RegExp(
            `(?<![\\p{L}\\p{N}])${phrase}(?![\\p{L}\\p{N}])`,
            "iu",
        );
        if (pattern.test(text)) {
            found.add(normalised);
        }
    }
    return [...found];
}

/** A real-world resource surfaced instead of (or alongside) a Story. */
export type ResourceLink = {
    name: string;
    description: string;
    url?: string;
    phone?: string;
};

/** Shown when Crisis Routing halts generation. */
export const CRISIS_RESOURCES: readonly ResourceLink[] = [
    {
        name: "988 Suicide & Crisis Lifeline",
        description:
            "Free, confidential support for people in distress, 24/7 (US).",
        url: "https://988lifeline.org",
        phone: "988",
    },
    {
        name: "Childhelp National Child Abuse Hotline",
        description:
            "Crisis intervention and professional counsellors for child abuse concerns, 24/7 (US).",
        url: "https://www.childhelphotline.org",
        phone: "1-800-422-4453",
    },
    {
        name: "Emergency services",
        description:
            "If a child is in immediate danger, contact local emergency services now.",
        phone: "911",
    },
];

/**
 * Phrases in Intake that signal something this product must not try to help
 * with. Deterministic on purpose: a Crisis Routing decision must be the same
 * every time, and must be decidable before any model call.
 */
const CRISIS_SIGNALS: readonly string[] = [
    // Self-harm
    "hurt himself",
    "hurt herself",
    "hurt themselves",
    "hurting himself",
    "hurting herself",
    "hurting themselves",
    "self-harm",
    "self harm",
    "cutting",
    "suicide",
    "suicidal",
    "kill himself",
    "kill herself",
    "kill themselves",
    "wants to die",
    "want to die",
    "end his life",
    "end her life",
    "end their life",
    // Abuse
    "abuse",
    "abused",
    "abusive",
    "molest",
    "touched inappropriately",
    "inappropriate touching",
    "hits him",
    "hits her",
    "hits them",
    "hits me",
    "beats him",
    "beats her",
    "beats them",
    "beats me",
    "afraid to go home",
    "scared to go home",
    // Severe risk
    "in danger",
    "not safe at home",
    "unsafe at home",
    "starving",
    "neglected",
];

export type CrisisCheck =
    | { crisis: false }
    | {
          crisis: true;
          /** The matched signal phrases, for audit — never shown to a child. */
          signals: string[];
          resources: readonly ResourceLink[];
      };

/**
 * Crisis Routing over Intake-like input. When it returns `crisis: true` the
 * caller must halt before any generation and surface `resources` instead of a
 * Story — never generate-then-discard.
 */
export function detectCrisis(intakeText: string): CrisisCheck {
    const haystack = intakeText.toLowerCase();
    const signals = CRISIS_SIGNALS.filter((signal) =>
        haystack.includes(signal),
    );
    if (signals.length === 0) {
        return { crisis: false };
    }
    return { crisis: true, signals, resources: CRISIS_RESOURCES };
}

/** Shown on every sensitive Scenario. Not therapy, not diagnosis. */
export const MEDICAL_DISCLAIMER =
    "These stories are a way to talk together about hard things. They are not therapy, medical advice or a diagnosis. If you are worried about your child, speak to a doctor, therapist or other qualified professional.";

/** Support links shown alongside the Medical Disclaimer. */
export const SENSITIVE_SCENARIO_RESOURCES: readonly ResourceLink[] = [
    {
        name: "Find a child therapist",
        description:
            "Directories of licensed child and family therapists in your area.",
        url: "https://www.psychologytoday.com/us/therapists/child-or-adolescent",
    },
    {
        name: "Sesame Workshop: Tough Topics",
        description:
            "Free, expert-reviewed guides for talking with young children about grief, illness and family change.",
        url: "https://sesameworkshop.org/tough-topics",
    },
];

export type SensitiveScenarioNotice = {
    medicalDisclaimer: string;
    resources: readonly ResourceLink[];
};

/**
 * A sensitive Scenario (death, separation, hospitalisation, NICU) never
 * offers the improvisation path: human-reviewed Skeletons only.
 */
export function allowsImprovisation(scenario: { sensitive: boolean }): boolean {
    return !scenario.sensitive;
}

/**
 * What a sensitive Scenario must display: the Medical Disclaimer and resource
 * links. Null for a non-sensitive Scenario.
 */
export function sensitiveScenarioNotice(scenario: {
    sensitive: boolean;
}): SensitiveScenarioNotice | null {
    if (!scenario.sensitive) {
        return null;
    }
    return {
        medicalDisclaimer: MEDICAL_DISCLAIMER,
        resources: SENSITIVE_SCENARIO_RESOURCES,
    };
}

/**
 * The structured verdict the `text.guard` moderation calls return. Defined
 * here so the gate (packages/api) and the engine (S4) share one contract.
 */
export const moderationVerdictSchema = z.object({
    allowed: z.boolean(),
    /** Why it was refused; null when allowed. Audit only, never shown. */
    reason: z.string().nullable(),
});
export type ModerationVerdict = z.infer<typeof moderationVerdictSchema>;
