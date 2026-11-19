import type { AppRouter } from "@cartoon/api/routers/index";
import type { inferProcedureInput, inferProcedureOutput } from "@trpc/server";

/**
 * The profile builder's draft state, and the pure rules around it (W4).
 *
 * The builder is a character being drawn, not a form being filled, so the
 * draft holds *half-made* answers: a Child who has a name and a hair colour
 * but no family yet is a perfectly valid thing to be in the middle of.
 * `toProfileInput` is the one gate between that and S1's `child.create`.
 *
 * ADR 0001: `familyStructure` starts as `null` and stays `null` until a
 * Guardian points at a picture. Nothing in this file supplies a default, and
 * `toProfileInput` refuses to build an input without one.
 *
 * ADR 0005: no field here holds or references a photograph.
 */

export type ChildView = inferProcedureOutput<AppRouter["child"]["get"]>;
export type ProfileInput = inferProcedureInput<AppRouter["child"]["create"]>;

type AgeBand = ProfileInput["ageBand"];
type ReadingLevel = ProfileInput["readingLevel"];
type FamilyStructure = ProfileInput["familyStructure"];

export type DraftAppearance = {
    skinTone: string;
    hairColour: string;
    hairTexture: string;
    hairLength: string;
    eyeColour: string;
    glasses: boolean;
    freckles: boolean;
    wheelchair: boolean;
    hearingAid: boolean;
    prosthetic: boolean;
    birthmark: boolean;
    feedingTube: boolean;
};

export type ProfileDraft = {
    name: string;
    namePronunciation: string;
    ageBand: AgeBand | null;
    readingLevel: ReadingLevel | null;
    pronouns: string;
    appearance: DraftAppearance;
    pets: { species: string; name: string }[];
    comfortObject: string;
    favouriteColour: string;
    favouriteAnimal: string;
    favouriteFood: string;
    familyStructure: FamilyStructure | null;
    sensitivities: {
        topicsToAvoid: string[];
        wordsToAvoid: string[];
        knownTriggers: string[];
    };
};

/**
 * A blank character. The appearance traits start on a drawable combination so
 * the preview has a face from the first step — but the three choices that
 * carry meaning (age, family, reading) start empty, because guessing them
 * would be the product telling a Guardian who their child is.
 */
export function emptyDraft(): ProfileDraft {
    return {
        name: "",
        namePronunciation: "",
        ageBand: null,
        readingLevel: null,
        pronouns: "",
        appearance: {
            skinTone: "light",
            hairColour: "brown",
            hairTexture: "wavy",
            hairLength: "short",
            eyeColour: "brown",
            glasses: false,
            freckles: false,
            wheelchair: false,
            hearingAid: false,
            prosthetic: false,
            birthmark: false,
            feedingTube: false,
        },
        pets: [],
        comfortObject: "",
        favouriteColour: "",
        favouriteAnimal: "",
        favouriteFood: "",
        familyStructure: null,
        sensitivities: {
            topicsToAvoid: [],
            wordsToAvoid: [],
            knownTriggers: [],
        },
    };
}

/** An existing Child, opened for another pass through the builder. */
export function draftFromChild(child: ChildView): ProfileDraft {
    const world = child.worldDetails ?? {};

    return {
        name: child.name,
        namePronunciation: child.namePronunciation ?? "",
        // The stored columns are plain text; the enums live in the input
        // schema, which validates them again on the way back in.
        ageBand: child.ageBand as AgeBand,
        readingLevel: child.readingLevel as ReadingLevel,
        pronouns: child.pronouns,
        appearance: { ...child.appearance },
        pets: (world.pets ?? []).map((pet) => ({
            species: pet.species,
            name: pet.name,
        })),
        comfortObject: world.comfortObject ?? "",
        favouriteColour: world.favouriteColour ?? "",
        favouriteAnimal: world.favouriteAnimal ?? "",
        favouriteFood: world.favouriteFood ?? "",
        familyStructure: child.familyStructure as FamilyStructure,
        sensitivities: {
            topicsToAvoid: [...(child.sensitivities?.topicsToAvoid ?? [])],
            wordsToAvoid: [...(child.sensitivities?.wordsToAvoid ?? [])],
            knownTriggers: [...(child.sensitivities?.knownTriggers ?? [])],
        },
    };
}

/** The steps, in the order the builder asks them. */
export const BUILDER_STEPS = [
    "name",
    "age",
    "pronouns",
    "look",
    "marks",
    "family",
    "world",
    "reading",
    "sensitivities",
    "review",
] as const;

export type BuilderStep = (typeof BUILDER_STEPS)[number];

/**
 * Can the builder move on from this step? Only the four steps that S1 needs
 * an answer for can block; everything else is allowed to be left empty,
 * because a sparse world is a valid world.
 */
export function canLeaveStep(step: BuilderStep, draft: ProfileDraft): boolean {
    switch (step) {
        case "name":
            return draft.name.trim().length > 0;
        case "age":
            return draft.ageBand !== null;
        case "pronouns":
            return draft.pronouns.trim().length > 0;
        case "family":
            return draft.familyStructure !== null;
        case "world":
            // A pet in a story needs a name; picking the picture and leaving
            // the name blank would drop the pet silently at save time.
            return draft.pets.every((pet) => pet.name.trim().length > 0);
        case "reading":
            return draft.readingLevel !== null;
        default:
            return true;
    }
}

/** The first step that still needs an answer, or null when none do. */
export function firstUnansweredStep(draft: ProfileDraft): BuilderStep | null {
    return (
        BUILDER_STEPS.find((step) => !canLeaveStep(step, draft)) ?? null
    );
}

function trimmedOrUndefined(value: string): string | undefined {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * The draft as S1's `ProfileInput`, or `null` while an answer is missing.
 * Returning `null` rather than filling a gap is the point: a Family Structure
 * this code invented would be a quiet lie about a Child's home (ADR 0001).
 */
export function toProfileInput(draft: ProfileDraft): ProfileInput | null {
    if (firstUnansweredStep(draft) !== null) {
        return null;
    }
    if (
        draft.ageBand === null ||
        draft.readingLevel === null ||
        draft.familyStructure === null
    ) {
        return null;
    }

    const pets = draft.pets
        .map((pet) => ({ species: pet.species.trim(), name: pet.name.trim() }))
        .filter((pet) => pet.species.length > 0 && pet.name.length > 0);

    return {
        name: draft.name.trim(),
        namePronunciation: trimmedOrUndefined(draft.namePronunciation) ?? null,
        ageBand: draft.ageBand,
        readingLevel: draft.readingLevel,
        pronouns: draft.pronouns.trim(),
        appearance: { ...draft.appearance },
        worldDetails: {
            ...(pets.length > 0 ? { pets } : {}),
            ...(trimmedOrUndefined(draft.comfortObject)
                ? { comfortObject: draft.comfortObject.trim() }
                : {}),
            ...(trimmedOrUndefined(draft.favouriteColour)
                ? { favouriteColour: draft.favouriteColour.trim() }
                : {}),
            ...(trimmedOrUndefined(draft.favouriteAnimal)
                ? { favouriteAnimal: draft.favouriteAnimal.trim() }
                : {}),
            ...(trimmedOrUndefined(draft.favouriteFood)
                ? { favouriteFood: draft.favouriteFood.trim() }
                : {}),
        },
        familyStructure: draft.familyStructure,
        sensitivities: {
            topicsToAvoid: [...draft.sensitivities.topicsToAvoid],
            wordsToAvoid: [...draft.sensitivities.wordsToAvoid],
            knownTriggers: [...draft.sensitivities.knownTriggers],
        },
    };
}

/** True once the Guardian has told us anything at all worth keeping. */
export function draftHasContent(draft: ProfileDraft): boolean {
    const blank = emptyDraft();
    return JSON.stringify(draft) !== JSON.stringify(blank);
}
