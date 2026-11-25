import type { AppRouter } from "@bramble/api/routers/index";
import type { IntakeQuestion } from "@bramble/story";
import type { inferProcedureInput, inferProcedureOutput } from "@trpc/server";

import { FIXTURE_CHILDREN, type HomeChild } from "./home";

/**
 * Seeded fixture content for the story creation flow (W5), alongside the
 * Home's fixtures in `./home.ts` (whose Children these reuse — there is one
 * cast of fake people across the signed-in surface, not two).
 *
 * A fresh database has no live Scenarios and no finalised Stories, so the
 * gallery and the Preview would both be blank screens with nothing to judge.
 * These rows exist so the flow can be designed and walked today; they are a
 * fallback, never a mask. The moment the real routers answer, the real rows
 * win, and `/stories/new?demo=1` forces the fixture gallery for design work.
 *
 * Typed as the routers' own outputs, so a change to `scenario.list`,
 * `scenario.get` or `story.get` breaks these at compile time.
 */

type ScenarioListOutput = inferProcedureOutput<AppRouter["scenario"]["list"]>;
type ScenarioGetOutput = inferProcedureOutput<AppRouter["scenario"]["get"]>;
type StoryGetOutput = inferProcedureOutput<AppRouter["story"]["get"]>;
type StoryBlueprintOutput = inferProcedureOutput<
    AppRouter["story"]["blueprint"]
>;
type StoryStartInput = inferProcedureInput<AppRouter["story"]["start"]>;

/** How a Story reached its Scenario, as `story.start` records it. */
export type StoryMappingInput = NonNullable<StoryStartInput["mapping"]>;

/**
 * What the Composer answers when a Situation maps to a Scenario (E17.2), as
 * the browser sees it. Written by hand rather than inferred, because the
 * HTTP client serialises the row's dates and the flow never reads them: this
 * is the slice the screens use, and the real answer is assignable to it.
 */
export type ComposeMapped = {
    outcome: "mapped";
    confident: boolean;
    confidence: number;
    scenario: GalleryScenario & {
        safety: ScenarioDetail["safety"];
        intakeQuestions?: unknown;
    };
    alternatives: Array<GalleryScenario & { confidence: number }>;
    prefill: Record<string, string | boolean>;
    mapping: StoryMappingInput;
};

/** The Blueprint as the screen renders it (E17.5), with the safety notice. */
export type BlueprintView = StoryBlueprintOutput;

/** One Scenario as the gallery needs it (the full `scenario.list` row). */
export type GalleryScenario = ScenarioListOutput[number];

/** What one Scenario's Intake screen needs, from `scenario.get`. */
export type ScenarioDetail = Pick<
    ScenarioGetOutput,
    "id" | "slug" | "title" | "blurb" | "category" | "sensitive" | "safety"
> & { intakeQuestions: IntakeQuestion[] };

export const FIXTURE_SCENARIOS: GalleryScenario[] = [
    {
        id: "fixture-scenario-new-sibling",
        slug: "a-new-baby-at-home",
        category: "family-changes",
        title: "A new baby at home",
        blurb: "For the week a new brother or sister arrives.",
        ageBands: ["2-4", "5-7"],
        sensitive: false,
    },
    {
        id: "fixture-scenario-first-day",
        slug: "first-day-at-a-new-school",
        category: "school-and-social",
        title: "First day at a new school",
        blurb: "For the night before a new classroom and new faces.",
        ageBands: ["2-4", "5-7", "8-10"],
        sensitive: false,
    },
    {
        id: "fixture-scenario-dark",
        slug: "the-dark-is-not-empty",
        category: "fears",
        title: "The dark is not empty",
        blurb: "For bedtimes that have grown long and frightening.",
        ageBands: ["2-4", "5-7"],
        sensitive: false,
    },
    {
        id: "fixture-scenario-hospital",
        slug: "a-night-in-hospital",
        category: "body-and-health",
        title: "A night in hospital",
        blurb: "For a stay away from home, with machines and new rules.",
        ageBands: ["5-7", "8-10"],
        sensitive: true,
    },
    {
        id: "fixture-scenario-big-feelings",
        slug: "when-the-big-feelings-come",
        category: "behaviour",
        title: "When the big feelings come",
        blurb: "For the storms that arrive faster than the words do.",
        ageBands: ["2-4", "5-7"],
        sensitive: false,
    },
    {
        id: "fixture-scenario-goodbye",
        slug: "saying-goodbye-to-a-pet",
        category: "loss-and-grief",
        title: "Saying goodbye to a pet",
        blurb: "For the first death a child meets, and the questions after.",
        ageBands: ["5-7", "8-10"],
        sensitive: true,
    },
];

/** Intake questions for the fixture Scenarios, in the authored shape. */
const FIXTURE_QUESTIONS: IntakeQuestion[] = [
    {
        key: "whenItHappens",
        label: "When does this happen?",
        type: "date",
        required: true,
    },
    {
        key: "whoIsThere",
        label: "Who will be there with them?",
        type: "text",
        required: true,
    },
    {
        key: "feelingNow",
        label: "How are they feeling about it right now?",
        type: "select",
        required: true,
        options: ["Excited", "Worried", "Cross", "Quiet about it"],
    },
    {
        key: "talkedAboutIt",
        label: "Have you talked about it together yet?",
        type: "boolean",
        required: true,
    },
];

const MEDICAL_DISCLAIMER_FALLBACK =
    "These stories are a way to talk together about hard things. They are not therapy, medical advice or a diagnosis. If you are worried about your child, speak to a doctor, therapist or other qualified professional.";

/** The fixture Intake for one fixture Scenario, sensitive notice included. */
export function fixtureScenarioDetail(slug: string): ScenarioDetail | null {
    const row = FIXTURE_SCENARIOS.find((item) => item.slug === slug);
    if (!row) return null;
    return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        blurb: row.blurb,
        category: row.category,
        sensitive: row.sensitive,
        safety: row.sensitive
            ? {
                  medicalDisclaimer: MEDICAL_DISCLAIMER_FALLBACK,
                  resources: [
                      {
                          name: "Find a child therapist",
                          description:
                              "Directories of licensed child and family therapists in your area.",
                          url: "https://www.psychologytoday.com/us/therapists/child-or-adolescent",
                      },
                  ],
              }
            : null,
        intakeQuestions: FIXTURE_QUESTIONS,
    };
}

const FIXTURE_CHILD = FIXTURE_CHILDREN[0];

/**
 * A finished fixture Story, so the Preview and the page-turn reader render
 * before the generation pipeline has ever run here.
 */
export const FIXTURE_STORY: StoryGetOutput = {
    id: "fixture-story-1",
    childId: FIXTURE_CHILD?.id ?? "fixture-child-rosa",
    scenarioId: "fixture-scenario-first-day",
    skeletonVersionId: "fixture-skeleton-1",
    profileVersionId: FIXTURE_CHILD?.profileVersionId ?? "fixture-profile-1",
    status: "ready_for_review",
    intakeAnswers: {
        whenItHappens: "2026-02-02",
        whoIsThere: "Dad and Biscuit",
        feelingNow: "Worried",
        talkedAboutIt: true,
    },
    failureReason: null,
    failureCode: null,
    title: "Rosa and the First Day",
    dedication: "For Rosa, who was brave before she felt brave.",
    parentLetter: {
        whatItDoes:
            "This story names the worry out loud and then shows it shrinking, so your child hears that being scared and going anyway are allowed at the same time.",
        howToUse:
            "Read it the night before, and once more in the morning if it helps. Let them turn the pages.",
        conversationPrompts: [
            "Which part of the morning felt the biggest?",
            "Who would you look for first in a new room?",
            "What would you want in your pocket for luck?",
        ],
    },
    textRetryCount: 0,
    illustrationRetryCount: 0,
    coverKey: null,
    coverUrl: null,
    situationText: null,
    mapping: null,
    blueprint: null,
    createdAt: new Date("2026-01-20T08:00:00.000Z"),
    updatedAt: new Date("2026-01-20T08:06:00.000Z"),
    pages: [
        "Rosa woke up before the sun did. Today the school was a new one.",
        "Her tummy felt like a jar of bees. Dad said bees mean something matters.",
        "The gate was tall and painted blue. Biscuit walked her all the way to it.",
        "Inside, a girl with red shoes said hello first. Rosa said hello back.",
        "At lunch Rosa found a window seat and nobody minded at all.",
        "On the way home she told Dad about the red shoes. The bees had gone quiet.",
    ].map((text, index) => ({
        id: `fixture-page-${index + 1}`,
        storyId: "fixture-story-1",
        pageNumber: index + 1,
        beatId: `beat-${index + 1}`,
        variantId: `variant-${index + 1}`,
        text,
        artKey: null,
        artUrl: null,
        createdAt: new Date("2026-01-20T08:05:00.000Z"),
        updatedAt: new Date("2026-01-20T08:05:00.000Z"),
    })),
};

/**
 * A Blueprint for a fixture Scenario, so the plan screen can be designed
 * before the real catalogue answers. The real one is rendered from the pinned
 * Skeleton by `story.blueprint`; this only has the shape, and says so.
 */
export function fixtureBlueprint(
    detail: ScenarioDetail,
    child: Pick<
        HomeChild,
        "name" | "familyStructure" | "worldDetails" | "lexicon"
    >,
    answers: Record<string, string | boolean>,
    mapping: StoryMappingInput | null,
): BlueprintView {
    const labels = new Map(
        detail.intakeQuestions.map((question) => [
            question.key,
            question.label,
        ]),
    );
    return {
        blueprint: {
            kind: "short",
            scenario: {
                id: detail.id,
                slug: detail.slug,
                title: detail.title,
                source: mapping?.source ?? "catalogue",
                confidence: mapping?.confidence ?? null,
                overridden: mapping?.overridden ?? false,
            },
            cast: [
                child.name,
                `their ${child.familyStructure.replace(/_/g, " ")}`,
                ...(child.worldDetails.pets ?? []).map(
                    (pet) => `${pet.name} (${pet.species})`,
                ),
            ],
            arc: [
                "meets-the-worry",
                "it-feels-too-big",
                "someone-notices",
                "a-tool-to-try",
                "tries-it-alone",
                "steady-ending",
            ].map((beatId, index) => ({
                beatId,
                label: beatId
                    .replace(/-/g, " ")
                    .replace(/^./, (c) => c.toUpperCase()),
                line: `${child.name} ${["meets the worry.", "feels it get too big.", "is noticed.", "is shown a tool.", "tries it alone.", "is still exactly themselves."][index]}`,
            })),
            doing: detail.blurb,
            lexicon: child.lexicon,
            answers: Object.entries(answers).map(([key, value]) => ({
                key,
                label: labels.get(key) ?? key,
                value,
            })),
        },
        safety: detail.safety,
    };
}
