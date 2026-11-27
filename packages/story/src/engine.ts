import type { IntakeAnswers } from "./intake";
import { applyLexicon, lexiconGuidance, type LexiconTerm } from "./lexicon";
import { readingLevelGuidance, type ReadingLevel } from "./reading-level";
import type { AgeBand, Beat, Skeleton, Variant } from "./skeleton";

/**
 * The rendering half of the engine: pure, no IO, no vendor imports.
 *
 * `(skeleton, profileVersion, intake) → page plan`. The plan is deterministic:
 * one Page per Beat, the Variant for the Child's Age Band chosen by
 * availability, variables interpolated by the engine itself. **The model
 * fills slots. The model does not choose Beats** — and it never supplies a
 * variable either, so every declared variable appears in the output by
 * construction, not by model obedience.
 *
 * Variant guidance is authored with two placeholder kinds:
 *   `{{variable}}`   — filled here, from the Profile Version and Intake.
 *   `{{slot:name}}`  — left for the model; `renderPageText` fills it later.
 *
 * A Variant that references an optional World Detail (say `{{petName}}`) is
 * only eligible when the Profile supplies it, so a missing detail can never
 * produce a dangling reference: the engine falls back to the next Variant for
 * the Age Band instead.
 */

/** The slice of a Profile Version the engine reads. Mirrors the DB row. */
export type EngineProfile = {
    name: string;
    pronouns: string;
    ageBand: AgeBand;
    /** ADR 0003: independent of ageBand; steers only vocabulary and sentence length. */
    readingLevel: ReadingLevel;
    familyStructure: string;
    worldDetails: {
        siblings?: { name: string; age: number }[];
        pets?: { name: string; species: string }[];
        comfortObject?: string;
        bestFriend?: string;
        favouriteColour?: string;
        favouriteAnimal?: string;
        favouriteFood?: string;
    };
    /**
     * The family's own words (E18.1), declared on the Profile Version. Told
     * to the model for the slots it fills and applied to the rendered page,
     * so they are used verbatim by construction. Optional: a Profile written
     * before the Lexicon existed is still a complete Profile.
     */
    lexicon?: LexiconTerm[];
};

export class EngineError extends Error {
    constructor(
        message: string,
        readonly beatId?: string,
    ) {
        super(message);
        this.name = "EngineError";
    }
}

/** A slot the model may fill on one Page. */
export type PageSlot = {
    name: string;
    /** What the model is asked to write into this slot. */
    instruction: string;
};

export type PlannedPage = {
    pageNumber: number;
    beatId: string;
    variantId: string;
    /** The full instruction sent to the model for this Page. */
    prompt: string;
    /** Variables already interpolated; `{{slot:name}}` left for the model. */
    template: string;
    slots: PageSlot[];
    /** The resolved variable values this Beat declared. */
    variables: Record<string, string>;
    /**
     * What the Blueprint says happens on this page for this Child (E17.5,
     * revised), when an agent composed it. The Guardian read this and
     * confirmed it, so it steers the slot fills — which is what makes
     * correcting a Blueprint change the Book rather than a caption about it.
     * Absent when the page's plan is its authored line, because then the
     * template already says everything the steer would.
     */
    steer?: string;
    /** The family words `renderPageText` writes into the page, verbatim. */
    lexicon: LexiconTerm[];
};

export type PagePlan = {
    ageBand: AgeBand;
    kind: Skeleton["kind"];
    pageCount: number;
    pages: PlannedPage[];
};

const VARIABLE_PATTERN = /\{\{([a-zA-Z][a-zA-Z0-9]*)\}\}/g;
const SLOT_PATTERN = /\{\{slot:([a-zA-Z][a-zA-Z0-9]*)\}\}/g;

/**
 * The variables available to a Skeleton: the Child's declared traits and
 * World Details (only the ones actually present) plus the Intake answers.
 * Absence is real absence — an optional detail that was not declared is not
 * a key here, which is what makes dangling references impossible.
 */
export function deriveVariables(
    profile: EngineProfile,
    intake: IntakeAnswers,
): Record<string, string> {
    const variables: Record<string, string> = {
        childName: profile.name,
        pronouns: profile.pronouns,
        familyStructure: profile.familyStructure,
    };

    const world = profile.worldDetails;
    const sibling = world.siblings?.[0];
    if (sibling) {
        variables.siblingName = sibling.name;
    }
    const pet = world.pets?.[0];
    if (pet) {
        variables.petName = pet.name;
        variables.petSpecies = pet.species;
    }
    for (const key of [
        "comfortObject",
        "bestFriend",
        "favouriteColour",
        "favouriteAnimal",
        "favouriteFood",
    ] as const) {
        const value = world[key];
        if (value) {
            variables[key] = value;
        }
    }

    for (const [key, value] of Object.entries(intake)) {
        variables[key] =
            typeof value === "boolean" ? (value ? "yes" : "no") : value;
    }

    return variables;
}

function referencedVariables(guidance: string): string[] {
    const names = new Set<string>();
    const withoutSlots = guidance.replace(SLOT_PATTERN, "");
    for (const match of withoutSlots.matchAll(VARIABLE_PATTERN)) {
        names.add(match[1] as string);
    }
    return [...names];
}

function slotNames(guidance: string): string[] {
    const names = new Set<string>();
    for (const match of guidance.matchAll(SLOT_PATTERN)) {
        names.add(match[1] as string);
    }
    return [...names];
}

/**
 * The first Variant for the Age Band that (a) references every variable the
 * Beat declares, so the declared variables are in the text by construction,
 * and (b) references only variables the Profile and Intake actually supply.
 */
function chooseVariant(
    beat: Beat,
    ageBand: AgeBand,
    available: Record<string, string>,
): Variant {
    const variants = beat.variants[ageBand];
    const declared = new Set(beat.requiredVariables);
    const eligible = variants.find((variant) => {
        const referenced = referencedVariables(variant.guidance);
        return (
            [...declared].every((name) => referenced.includes(name)) &&
            referenced.every((name) => available[name] !== undefined)
        );
    });
    if (!eligible) {
        const missing = beat.requiredVariables.filter(
            (name) => available[name] === undefined,
        );
        throw new EngineError(
            missing.length > 0
                ? `Beat "${beat.id}" declares variables with no value: ${missing.join(", ")}`
                : `Beat "${beat.id}" has no Variant for Age Band ${ageBand} whose references are all available`,
            beat.id,
        );
    }
    return eligible;
}

function buildPrompt(
    template: string,
    slots: PageSlot[],
    variables: Record<string, string>,
    readingLevel: ReadingLevel,
    lexicon: readonly LexiconTerm[],
    steer: string | undefined,
): string {
    const variableLines = Object.entries(variables)
        .map(([name, value]) => `- ${name}: ${value}`)
        .join("\n");
    const slotLines = slots
        .map((slot) => `- ${slot.name}: ${slot.instruction}`)
        .join("\n");
    const words = lexiconGuidance(lexicon);
    return [
        "You are writing one page of a therapeutic picture book for a child.",
        "The page text below is fixed. Fill ONLY the named slots; do not add, remove or reorder anything else.",
        "",
        `Page text:\n${template}`,
        "",
        `About this story:\n${variableLines}`,
        "",
        ...(steer
            ? [
                  `What happens on this page, as the parent confirmed it:\n${steer}`,
                  "This is the plan for this page and the fills must match it. It never replaces the fixed text above.",
                  "",
              ]
            : []),
        `Slots to fill:\n${slotLines}`,
        "",
        ...(words ? [words, ""] : []),
        readingLevelGuidance(readingLevel),
    ].join("\n");
}

/**
 * The pure core of S4. Deterministic: the same Skeleton, Profile Version and
 * Intake answers give the identical plan every time. Throws `EngineError`
 * when a Beat's declared variables cannot be supplied — callers surface that
 * before any generation starts.
 */
export type PagePlanOptions = {
    /**
     * The confirmed Blueprint's composed lines, by Beat id (E17.5, revised).
     * A Beat with no entry is planned by its authored template alone, which
     * is exactly how every plan was built before composition existed — so
     * omitting this gives byte-identical output to the old call.
     */
    steers?: Record<string, string>;
};

export function buildPagePlan(
    skeleton: Skeleton,
    profile: EngineProfile,
    intake: IntakeAnswers,
    options: PagePlanOptions = {},
): PagePlan {
    const available = deriveVariables(profile, intake);
    const steers = options.steers ?? {};
    const lexicon = profile.lexicon ?? [];

    const pages = skeleton.beats.map((beat, index): PlannedPage => {
        const variant = chooseVariant(beat, profile.ageBand, available);

        const referenced = referencedVariables(variant.guidance);
        const variables: Record<string, string> = {};
        for (const name of referenced) {
            variables[name] = available[name] as string;
        }

        let template = variant.guidance;
        const slots: PageSlot[] = slotNames(template).map((name) => ({
            name,
            instruction: `Write this part of the page, continuing the fixed text naturally for a child aged ${profile.ageBand}.`,
        }));
        if (slots.length === 0) {
            template = `${template} {{slot:narration}}`;
            slots.push({
                name: "narration",
                instruction: `Write one or two sentences completing this page for a child aged ${profile.ageBand}.`,
            });
        }
        for (const [name, value] of Object.entries(variables)) {
            template = template.replaceAll(`{{${name}}}`, value);
        }

        const steer = steers[beat.id]?.trim() || undefined;

        return {
            pageNumber: index + 1,
            beatId: beat.id,
            variantId: variant.id,
            prompt: buildPrompt(
                template,
                slots,
                variables,
                profile.readingLevel,
                lexicon,
                steer,
            ),
            template,
            slots,
            variables,
            lexicon,
            ...(steer ? { steer } : {}),
        };
    });

    return {
        ageBand: profile.ageBand,
        kind: skeleton.kind,
        pageCount: pages.length,
        pages,
    };
}

/**
 * Composes the final Page text from the engine's template and the model's
 * slot fills. The engine owns everything outside the slots, which is what
 * guarantees every declared variable appears in the output. The family's
 * words (E18.1) are written in last, over the whole page, for the same
 * reason: verbatim by construction, not by model obedience.
 */
export function renderPageText(
    page: Pick<PlannedPage, "template" | "slots"> &
        Partial<Pick<PlannedPage, "lexicon">>,
    slotFills: Record<string, string>,
): string {
    let text = page.template;
    for (const slot of page.slots) {
        const fill = slotFills[slot.name];
        if (fill === undefined) {
            throw new EngineError(`Slot "${slot.name}" was not filled`);
        }
        text = text.replaceAll(`{{slot:${slot.name}}}`, fill);
    }
    return applyLexicon(text.trim(), page.lexicon ?? []);
}

/**
 * The part of a Page this generation actually wrote: the slot fills alone.
 *
 * Reading Level (S5) is measured on this, not on the rendered Page. The text
 * around the slots is engine-owned and chosen by Age Band (ADR 0003), and the
 * prompt tells the model it is fixed — so a cap it breaks is a Skeleton
 * authoring fact, identical on every attempt. Counting it would burn the whole
 * retry budget re-reading the same sentence and then lose the Story over text
 * no retry could ever change.
 */
export function authoredText(
    page: Pick<PlannedPage, "slots">,
    slotFills: Record<string, string>,
): string {
    return page.slots
        .map((slot) => {
            const fill = slotFills[slot.name];
            if (fill === undefined) {
                throw new EngineError(`Slot "${slot.name}" was not filled`);
            }
            return fill.trim();
        })
        .join(" ");
}
