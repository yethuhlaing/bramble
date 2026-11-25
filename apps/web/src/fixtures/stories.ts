import type { AppRouter } from "@bramble/api/routers/index";
import type { IntakeQuestion } from "@bramble/story";
import type { inferProcedureOutput } from "@trpc/server";

import { FIXTURE_CHILDREN } from "./home";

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
