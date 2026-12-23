import type { IntakeAnswers } from "./intake";
import { applyLexicon, lexiconGuidance, type LexiconTerm } from "./lexicon";
import { readingLevelGuidance, type ReadingLevel } from "./reading-level";
import {
    framingFor,
    influenceLines,
    sceneNoteGuidance,
    type Framing,
    type StorySettings,
} from "./settings";
import { shotGuidance, stillSceneNoteGuidance } from "./shot";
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
    /**
     * How this page's picture is framed (ADR 0012). Chosen by position so
     * no two adjacent pages are framed alike; the writer is told it when
     * it writes the Scene Note and the illustrator when it draws.
     */
    framing: Framing;
    /**
     * The Storyline's Takeaway (SM4), on the last Page only: the writer is
     * told to have the Hero say or think it. Absent on every other Page and
     * on a Story whose Shape carries none.
     */
    takeaway?: string;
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

/**
 * What a composed page's prompt is told about the book it is part of.
 *
 * A composed page has no authored text (ADR 0009): its whole text is written
 * here. So the continuity the authored templates used to supply has to come
 * from somewhere, and this is it — the model is shown the whole plan and
 * told which page it is writing, so page four follows page three instead of
 * restarting the story.
 */
export type StoryContext = {
    title: string;
    /** What the Story is about, from the Brief. */
    summary: string;
    cast: readonly string[];
    /** Every page's plan line, in order. */
    arc: readonly { label: string; line: string }[];
};

/**
 * What the writer is, on every call that writes words a Child will hear:
 * each page, the title and the dedication. One system prompt, so the
 * book has one voice and the per-page prompt carries only what differs
 * between pages (ADR 0012 Influences, the plan line, the Scene Note).
 *
 * The tense is pinned here, not left to "be consistent": pages are
 * written in parallel, so no page can see what tense its neighbour chose.
 * The word budget is explained here and enforced by Reading Level, because
 * the PDF shrinks the type until a page fits the Text Well.
 */
export const WRITER_SYSTEM = [
    "You are the writer of a therapeutic picture book for one child, made from what their parent told us. It is printed as a PDF and read aloud by that parent, one page per picture.",
    "",
    "How the book sounds:",
    "- Write to be read aloud: short sentences, a steady rhythm, words that sit easily in an adult's mouth. Repetition and a small refrain are welcome where they come naturally. Never force a rhyme.",
    "- Present tense, third person, the child named by name. Every page uses the same tense; never switch.",
    "- Concrete and bodily: what the child sees, holds, hears and does. Name the feeling in plain words and leave it there. Do not explain it, reason with it, or hurry it.",
    "- Short dialogue is fine when a page needs it: a line or two in double quotes, never a speech.",
    "- No moral, no lesson, no sentence telling the child how to feel, no promise the hard thing is gone. Adults stay close and do small things; they do not deliver answers.",
    "- Nothing frightening, nothing graphic.",
    "",
    "What a page is:",
    "- One moment: the moment its plan line describes and nothing beyond it. Do not bring later pages forward or recap earlier ones.",
    "- Only the first page introduces the child and the place. Later pages assume the reader knows them.",
    "- The words are printed over the bottom third of the picture. Keep to the word budget; a long page is shrunk to fit and becomes hard to read.",
    "",
    "Return only the fields asked for. No title, no page number, no heading, no markdown, no quotation marks around the whole page.",
].join("\n");

/**
 * A variable name as the model should read it: "favouriteColour" is a
 * key, "favourite colour" is a fact about a child. Intake keys are
 * arbitrary, so this is mechanical rather than a lookup.
 */
function variableLabel(name: string): string {
    return name
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .toLowerCase();
}

function variableLines(variables: Record<string, string>): string {
    return Object.entries(variables)
        .map(([name, value]) => `- ${variableLabel(name)}: ${value}`)
        .join("\n");
}

/**
 * The prompt for a page that has no authored text: the model writes the
 * whole page from its plan line.
 *
 * The instructions are tighter than a slot fill's precisely because there is
 * no authored sentence holding the page's shape. The page must do its plan
 * line and nothing beyond it, because "and nothing beyond it" is what stops
 * one page quietly telling the rest of the story.
 */
function buildComposedPrompt(
    pageNumber: number,
    pageCount: number,
    steer: string,
    variables: Record<string, string>,
    readingLevel: ReadingLevel,
    lexicon: readonly LexiconTerm[],
    context: StoryContext | undefined,
    settings: StorySettings | undefined,
    pictureGuidance: string,
): string {
    const words = lexiconGuidance(lexicon);
    const about = variableLines(variables);
    const influences = settings ? influenceLines(settings, "writer") : [];

    return [
        `This is page ${pageNumber} of ${pageCount}. Write the text of this page.`,
        "",
        ...(context
            ? [
                  `The book: "${context.title}" — ${context.summary}`,
                  `Who is in it: ${context.cast.join(", ")}.`,
                  "",
                  "The whole plan, which the parent has read and confirmed:",
                  ...context.arc.map(
                      (step, index) =>
                          `${index + 1}. ${step.label}: ${step.line}${
                              index + 1 === pageNumber ? "   ← this page" : ""
                          }`,
                  ),
                  "",
              ]
            : []),
        `What happens on this page:\n${steer}`,
        "Write exactly this and no more.",
        "",
        ...(about ? [`About this child:\n${about}`, ""] : []),
        ...(influences.length > 0 ? [...influences, ""] : []),
        ...(words ? [words, ""] : []),
        readingLevelGuidance(readingLevel),
        "",
        pictureGuidance,
    ].join("\n");
}

function buildPrompt(
    template: string,
    slots: PageSlot[],
    variables: Record<string, string>,
    readingLevel: ReadingLevel,
    lexicon: readonly LexiconTerm[],
    steer: string | undefined,
    settings: StorySettings | undefined,
    pictureGuidance: string,
): string {
    const about = variableLines(variables);
    const slotLines = slots
        .map((slot) => `- ${slot.name}: ${slot.instruction}`)
        .join("\n");
    const words = lexiconGuidance(lexicon);
    const influences = settings ? influenceLines(settings, "writer") : [];
    return [
        "The page text below is fixed. Fill ONLY the named slots; do not add, remove or reorder anything else. Match the tense the fixed text uses.",
        "",
        `Page text:\n${template}`,
        "",
        `About this story:\n${about}`,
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
        ...(influences.length > 0 ? [...influences, ""] : []),
        ...(words ? [words, ""] : []),
        readingLevelGuidance(readingLevel),
        "",
        pictureGuidance,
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
    /**
     * The book this page belongs to, for pages that have no authored text
     * (ADR 0009). Omitted for a Skeleton whose Variants carry prose, where
     * the template already supplies the continuity.
     */
    context?: StoryContext;
    /**
     * The Story Settings (ADR 0012). Their writer Influences are appended
     * to every page's prompt. Omitted, a plan is byte-identical to one made
     * before Settings existed, except for the Scene Note the writer is now
     * always asked for.
     */
    settings?: StorySettings;
    /**
     * The confirmed Storyline's Takeaway (SM4). Given to the last Page's
     * writer and no other, to be rendered as the Hero's own words. Omitted
     * for a Hard feeling Story, whose last Page is planned as it always was.
     */
    takeaway?: string | null;
    /**
     * What the pages become (SM17). A Film's page is a Shot: its words are
     * capped short, its Scene Note keeps no Text Well, and the writer also
     * writes a Motion Note. A Book when omitted.
     */
    medium?: "book" | "film";
};

/**
 * How the last Page's writer is handed the Takeaway: as the Hero's own
 * line, never as the narrator's comment on the story.
 */
function takeawayGuidance(heroName: string, takeaway: string): string {
    return [
        `End this page with ${heroName} saying or thinking this thought, in ${heroName}'s own words: "${takeaway}"`,
        `It belongs to ${heroName}. The narrator never states it, explains it or turns it into a lesson for the reader.`,
    ].join("\n");
}

/**
 * Whether a Variant contributes any text of its own, or is a bare slot.
 *
 * A bare slot is the composed case: the page has no authored sentence, so it
 * is written whole rather than filled in. Deciding it from the template
 * rather than from a flag means `buildPagePlan` needs to know nothing about
 * where the Skeleton came from — a composed Arc and an authored Skeleton are
 * the same input to it.
 */
function isBareSlot(template: string): boolean {
    return template.replace(SLOT_PATTERN, "").trim().length === 0;
}

export function buildPagePlan(
    skeleton: Skeleton,
    profile: EngineProfile,
    intake: IntakeAnswers,
    options: PagePlanOptions = {},
): PagePlan {
    const available = deriveVariables(profile, intake);
    const steers = options.steers ?? {};
    const lexicon = profile.lexicon ?? [];
    const takeaway = options.takeaway?.trim() || undefined;
    const lastIndex = skeleton.beats.length - 1;
    const film = options.medium === "film";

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

        /**
         * A page with no authored text is written whole from its plan line,
         * so the line is not optional there the way a steer is: without it
         * the page has nothing at all to say. A composed Arc always supplies
         * one (`arcSteers` includes every line, fallbacks included), and a
         * Skeleton that somehow reaches here as a bare slot with no steer
         * falls back to the slot-filling prompt rather than failing.
         */
        const composedPage =
            isBareSlot(variant.guidance) && steer !== undefined;
        const framing = framingFor(index + 1);
        const pageTakeaway = index === lastIndex ? takeaway : undefined;
        const pictureGuidance = film
            ? `${stillSceneNoteGuidance(framing)}\n\n${shotGuidance(profile.name)}`
            : sceneNoteGuidance(framing);

        const prompt = composedPage
            ? buildComposedPrompt(
                  index + 1,
                  skeleton.beats.length,
                  steer,
                  // Every variable, not the Beat's: a composed Beat
                  // references none, so the page would otherwise be
                  // written without knowing the Child's name.
                  available,
                  profile.readingLevel,
                  lexicon,
                  options.context,
                  options.settings,
                  pictureGuidance,
              )
            : buildPrompt(
                  template,
                  slots,
                  variables,
                  profile.readingLevel,
                  lexicon,
                  steer,
                  options.settings,
                  pictureGuidance,
              );

        return {
            pageNumber: index + 1,
            beatId: beat.id,
            variantId: variant.id,
            prompt: pageTakeaway
                ? `${prompt}\n\n${takeawayGuidance(profile.name, pageTakeaway)}`
                : prompt,
            template,
            slots,
            variables,
            lexicon,
            framing,
            ...(steer ? { steer } : {}),
            ...(pageTakeaway ? { takeaway: pageTakeaway } : {}),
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
