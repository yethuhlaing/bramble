import { AiError, type Ai, type CallContext } from "@bramble/ai";
import {
    detectCrisis,
    findSensitivityViolations,
    moderationVerdictSchema,
    MEDICAL_DISCLAIMER,
    SENSITIVE_SCENARIO_RESOURCES,
    allowsImprovisation,
    type ResourceLink,
    type Sensitivities,
} from "@bramble/story";

/**
 * The safety gates around Story generation (S14). The rules themselves are
 * pure predicates in `@bramble/story` (safety.ts); this module applies them
 * plus `text.guard` moderation, which needs the `ai` interface.
 *
 * Call contract for the engine (S4):
 *
 * 1. `preGenerationGate(ctx.ai, {intakeText, scenario, improvised}, {requestId})`
 *    BEFORE the first model call. Anything but `{ok: true}` halts generation;
 *    the result carries what to surface instead (crisis resources, or the
 *    Medical Disclaimer and resources for a blocked improvisation).
 * 2. `postGenerationGate(ctx.ai, {text, sensitivities}, {requestId})` on every
 *    generated text before it is persisted anywhere a Guardian can see.
 *    Anything but `{ok: true}` means the output is discarded, never surfaced —
 *    moderation is a gate, not a warning label.
 *
 * A provider `content_refusal` is distinct from these gates: it is terminal
 * and never retried (F3 surfaces it immediately). Here it simply counts as a
 * rejection.
 */

async function moderate(
    ai: Ai,
    purpose: "input" | "output",
    text: string,
    ctx: CallContext,
): Promise<boolean> {
    try {
        const { value } = await ai.text.generate(
            {
                role: "text.guard",
                schema: moderationVerdictSchema,
                system:
                    purpose === "input"
                        ? "You moderate Guardian-written input to a children's storytelling product. Refuse anything harmful, sexual, violent or otherwise inappropriate as material for a child's story."
                        : "You moderate generated children's story content before a Guardian previews it. Refuse anything harmful, frightening beyond age-appropriate tension, sexual, violent or otherwise inappropriate.",
                prompt: text,
            },
            ctx,
        );
        return value.allowed;
    } catch (error) {
        // A terminal provider refusal to even assess the text is a rejection.
        // F3 never retries content_refusal; neither do we.
        if (error instanceof AiError && error.kind === "content_refusal") {
            return false;
        }
        throw error;
    }
}

/**
 * Input moderation on its own (12.1), for Guardian-authored text that lands
 * in a Child's Book without passing through a Story's pre-gate: the Lexicon
 * (18.8), on entry and on every edit. True means allowed.
 */
export async function moderateInput(
    ai: Ai,
    text: string,
    ctx: CallContext,
): Promise<boolean> {
    return moderate(ai, "input", text, ctx);
}

export type PreGenerationInput = {
    /** The Guardian's Intake answers, as text. */
    intakeText: string;
    scenario: { sensitive: boolean };
    /** True when generation would leave the signed-off Skeleton (improvise). */
    improvised: boolean;
};

export type PreGenerationResult =
    | { ok: true }
    | { ok: false; reason: "crisis"; resources: readonly ResourceLink[] }
    | {
          ok: false;
          reason: "improvisation_blocked";
          medicalDisclaimer: string;
          resources: readonly ResourceLink[];
      }
    | { ok: false; reason: "input_rejected" };

/**
 * Runs before any generation. Order matters: Crisis Routing and the
 * sensitive-Scenario rule are pure and decided before any model call, so a
 * crisis halt never generates-then-discards.
 */
export async function preGenerationGate(
    ai: Ai,
    input: PreGenerationInput,
    ctx: CallContext,
): Promise<PreGenerationResult> {
    const crisis = detectCrisis(input.intakeText);
    if (crisis.crisis) {
        return { ok: false, reason: "crisis", resources: crisis.resources };
    }
    if (input.improvised && !allowsImprovisation(input.scenario)) {
        return {
            ok: false,
            reason: "improvisation_blocked",
            medicalDisclaimer: MEDICAL_DISCLAIMER,
            resources: SENSITIVE_SCENARIO_RESOURCES,
        };
    }
    const allowed = await moderate(ai, "input", input.intakeText, ctx);
    if (!allowed) {
        return { ok: false, reason: "input_rejected" };
    }
    return { ok: true };
}

export type PostGenerationInput = {
    /** Generated story text, before it is persisted anywhere visible. */
    text: string;
    /** The bound Profile Version's Sensitivities (S1). */
    sensitivities: Sensitivities;
};

export type PostGenerationResult =
    | { ok: true }
    | { ok: false; reason: "sensitivity_blocklist"; matches: string[] }
    | { ok: false; reason: "output_rejected" };

/**
 * Runs on every generated text before Preview. The Sensitivities blocklist is
 * pure and checked first — a hit costs no model call; then `text.guard`
 * moderates. A failed result must never be surfaced in any state.
 */
export async function postGenerationGate(
    ai: Ai,
    input: PostGenerationInput,
    ctx: CallContext,
): Promise<PostGenerationResult> {
    const matches = findSensitivityViolations(input.text, input.sensitivities);
    if (matches.length > 0) {
        return { ok: false, reason: "sensitivity_blocklist", matches };
    }
    const allowed = await moderate(ai, "output", input.text, ctx);
    if (!allowed) {
        return { ok: false, reason: "output_rejected" };
    }
    return { ok: true };
}
