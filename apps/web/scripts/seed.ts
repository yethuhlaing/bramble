/**
 * Seeds the Scenario catalogue.
 *
 * The catalogue is authored through `scenario.*` (no deploy), but a fresh
 * database has nothing in it, and `scenario.list` filters on `liveAt`: an
 * empty catalogue makes `/stories/new` fall back to fixtures, and a fixture
 * Scenario id then 404s in `story.start`. This script is the ONE Scenario
 * that makes the whole loop walkable locally.
 *
 * It writes through the same schemas the router validates with
 * (`scenarioInputSchema`, `intakeQuestionsSchema`, `parseSkeleton`), so a
 * seeded Scenario is exactly as legal as an authored one. It does not call
 * the router, because every authoring procedure is `protectedProcedure` and
 * a script has no session.
 *
 * Idempotent, and deliberately conservative: an existing live Skeleton is
 * left alone (live versions are immutable, and a Story may be pinned to one).
 * Re-running after an edit therefore reports what it skipped rather than
 * silently diverging from what is live.
 *
 * THE BEAT TEXT BELOW IS PLACEHOLDER. It is structurally valid and reads
 * sanely, but it carries no clinical sign-off — `reviewedBy` says so. Replace
 * it before this is in front of a real Guardian.
 */
import { createDb } from "@bramble/db";
import { scenario, skeletonVersion } from "@bramble/db/schema/story";
import {
    AGE_BANDS,
    type AgeBand,
    type Beat,
    buildPagePlan,
    type EngineProfile,
    intakeQuestionsSchema,
    type IntakeAnswers,
    parseSkeleton,
    scenarioInputSchema,
    type Skeleton,
    type SkeletonKind,
} from "@bramble/story";
import { and, eq } from "drizzle-orm";

import { ENV } from "../src/env";

/** Recorded as the clinical reviewer, so seeded content is never mistaken for signed-off content. */
const REVIEWER = "SEED — placeholder content, not clinically reviewed";
const SAMPLE_NOTES =
    "Seeded for local development. No sample output was reviewed.";

/* ------------------------------------------------------------- authoring */

type BandText = Record<AgeBand, string[]>;

/**
 * One Beat, with its Variants written per Age Band.
 *
 * Variant order is preference order: the engine takes the first Variant whose
 * references are all available, so a Variant using an optional World Detail
 * goes first and a plainer one follows it. `requiredVariables` stays minimal
 * on purpose — every Variant for the Beat must reference all of them, so a
 * long list is what makes a Beat unsatisfiable.
 */
function beat(id: string, requiredVariables: string[], text: BandText): Beat {
    return {
        id,
        requiredVariables,
        variants: Object.fromEntries(
            AGE_BANDS.map((band) => [
                band,
                text[band].map((guidance, index) => ({
                    id: `${id}-${band}-${index + 1}`,
                    guidance,
                })),
            ]),
        ) as Beat["variants"],
    };
}

/**
 * "A new sibling", as a Short Skeleton: six Beats carrying a complete arc
 * (ADR 0004) — the steady before, the news, the feelings, the wobble, finding
 * a place, and a steady after.
 */
const SHORT_BEATS: Beat[] = [
    beat(
        "ordinary-world",
        ["childName"],
        {
            "2-4": [
                "{{childName}} had a morning that went the same good way every day. {{slot:narration}}",
            ],
            "5-7": [
                "Before anything changed, {{childName}} knew exactly how the days went. {{slot:narration}}",
            ],
            "8-10": [
                "{{childName}} could have drawn a map of an ordinary week, and every road on it led somewhere familiar. {{slot:narration}}",
            ],
        },
    ),
    beat(
        "news-arrives",
        ["childName", "babyName"],
        {
            "2-4": [
                "Then came the news. A baby called {{babyName}} was coming, around {{dueDate}}. {{childName}} listened very carefully. {{slot:narration}}",
                "Then came the news. A baby called {{babyName}} was coming. {{childName}} listened very carefully. {{slot:narration}}",
            ],
            "5-7": [
                "Then came the news: a baby called {{babyName}} would arrive around {{dueDate}}. {{childName}} heard every word of it. {{slot:narration}}",
                "Then came the news: a baby called {{babyName}} was on the way. {{childName}} heard every word of it. {{slot:narration}}",
            ],
            "8-10": [
                "The news arrived the way big news does — all at once. A baby, {{babyName}}, due around {{dueDate}}. {{childName}} said nothing for a moment. {{slot:narration}}",
                "The news arrived the way big news does — all at once. A baby, called {{babyName}}. {{childName}} said nothing for a moment. {{slot:narration}}",
            ],
        },
    ),
    beat(
        "big-feelings",
        ["childName", "feeling"],
        {
            "2-4": [
                "Inside, {{childName}} felt {{feeling}}. That feeling was allowed. {{slot:narration}}",
            ],
            "5-7": [
                "{{childName}} felt {{feeling}}, and the feeling was big enough to fill a whole room. Every bit of it was allowed. {{slot:narration}}",
            ],
            "8-10": [
                "What {{childName}} felt was {{feeling}}, and it did not politely wait its turn. Feelings about a new baby rarely do, and none of them are the wrong ones to have. {{slot:narration}}",
            ],
        },
    ),
    beat(
        "the-wobble",
        ["childName"],
        {
            "2-4": [
                "On the wobbly day, {{childName}} held {{comfortObject}} tight. {{slot:narration}}",
                "On the wobbly day, {{childName}} wanted everything to stay exactly the same. {{slot:narration}}",
            ],
            "5-7": [
                "There was a wobbly day. {{childName}} held on to {{comfortObject}} and wished the whole thing would slow down. {{slot:narration}}",
                "There was a wobbly day, when {{childName}} wished the whole thing would slow down. {{slot:narration}}",
            ],
            "8-10": [
                "The wobbly day came without warning. {{childName}} found {{comfortObject}} and held it, which is a reasonable thing to do when the ground moves. {{slot:narration}}",
                "The wobbly day came without warning, and {{childName}} wanted, fiercely, for nothing to change at all. {{slot:narration}}",
            ],
        },
    ),
    beat(
        "finding-a-place",
        ["childName", "babyName"],
        {
            "2-4": [
                "Then {{childName}} found a job with {{babyName}} that was only {{childName}}'s. {{slot:narration}}",
            ],
            "5-7": [
                "Slowly, {{childName}} worked out where {{childName}} fitted in a family with {{babyName}} in it — not smaller, just different. {{slot:narration}}",
            ],
            "8-10": [
                "It took time, but {{childName}} found the shape of it: a family with {{babyName}} in it was not a family with less room, only a family arranged differently. {{slot:narration}}",
            ],
        },
    ),
    beat(
        "steady-ending",
        ["childName", "babyName"],
        {
            "2-4": [
                "{{babyName}} was small. {{childName}} was still {{childName}}. {{slot:narration}}",
            ],
            "5-7": [
                "{{babyName}} was new, and {{childName}} was still exactly, completely {{childName}}. {{slot:narration}}",
            ],
            "8-10": [
                "{{babyName}} was new, and newness takes up a lot of space for a while. But {{childName}} was still {{childName}} — that part was never up for negotiation. {{slot:narration}}",
            ],
        },
    ),
];

/**
 * The full-length Skeleton. Same arc, given room: the middle is where a
 * longer book earns its length, so the extra Beats sit around the wobble
 * rather than at the ends.
 */
const FULL_BEATS: Beat[] = [
    SHORT_BEATS[0]!,
    beat(
        "a-change-is-coming",
        ["childName"],
        {
            "2-4": [
                "Then grown-ups started whispering. {{childName}} noticed. {{slot:narration}}",
            ],
            "5-7": [
                "Something was different before anyone said so, and {{childName}} noticed it first. {{slot:narration}}",
            ],
            "8-10": [
                "Children always know before they are told. {{childName}} had known for a week that something was coming. {{slot:narration}}",
            ],
        },
    ),
    SHORT_BEATS[1]!,
    beat(
        "the-questions",
        ["childName", "babyName"],
        {
            "2-4": [
                "{{childName}} had questions about {{babyName}}. Lots of them. {{slot:narration}}",
            ],
            "5-7": [
                "{{childName}} had questions about {{babyName}}, and asked the ones that were easiest to say out loud first. {{slot:narration}}",
            ],
            "8-10": [
                "{{childName}} had questions about {{babyName}} — the easy ones, and one underneath them that was harder to get out. {{slot:narration}}",
            ],
        },
    ),
    SHORT_BEATS[2]!,
    beat(
        "the-waiting",
        ["childName"],
        {
            "2-4": [
                "Waiting took a long, long time. {{childName}} waited anyway. {{slot:narration}}",
            ],
            "5-7": [
                "The waiting went on and on for {{childName}}, the way waiting does when something big is at the end of it. {{slot:narration}}",
            ],
            "8-10": [
                "Waiting is its own kind of work, and {{childName}} did it for weeks before anything actually happened. {{slot:narration}}",
            ],
        },
    ),
    SHORT_BEATS[3]!,
    beat(
        "someone-notices",
        ["childName"],
        {
            "2-4": [
                "A grown-up sat down next to {{childName}} and stayed. {{slot:narration}}",
            ],
            "5-7": [
                "Someone noticed, and sat down beside {{childName}}, and did not rush. {{slot:narration}}",
            ],
            "8-10": [
                "Someone noticed — which is what children need far more than they need an explanation — and sat down with {{childName}} without hurrying it. {{slot:narration}}",
            ],
        },
    ),
    beat(
        "saying-it-out-loud",
        ["childName"],
        {
            "2-4": [
                "{{childName}} said the hard thing out loud. Nothing bad happened. {{slot:narration}}",
            ],
            "5-7": [
                "{{childName}} said the hard thing out loud, and the world stayed exactly where it was. {{slot:narration}}",
            ],
            "8-10": [
                "So {{childName}} said it — the real one, the one underneath — and discovered that saying it did not break anything. {{slot:narration}}",
            ],
        },
    ),
    beat(
        "the-baby-arrives",
        ["childName", "babyName"],
        {
            "2-4": [
                "Then {{babyName}} was really, truly here. {{childName}} looked and looked. {{slot:narration}}",
            ],
            "5-7": [
                "And then {{babyName}} was here, actually here, and {{childName}} looked for a long time. {{slot:narration}}",
            ],
            "8-10": [
                "Then {{babyName}} arrived, and was somehow both exactly what {{childName}} had pictured and nothing like it. {{slot:narration}}",
            ],
        },
    ),
    SHORT_BEATS[4]!,
    beat(
        "a-job-of-my-own",
        ["childName", "babyName"],
        {
            "2-4": [
                "There was one thing only {{childName}} could do for {{babyName}}. {{slot:narration}}",
            ],
            "5-7": [
                "It turned out there was something {{babyName}} needed that only {{childName}} could give. {{slot:narration}}",
            ],
            "8-10": [
                "There was, it turned out, a job that belonged to {{childName}} alone — not a chore handed down, but something {{babyName}} could only get from one person. {{slot:narration}}",
            ],
        },
    ),
    SHORT_BEATS[5]!,
];

const SHORT_SKELETON: Skeleton = parseSkeleton({
    kind: "short",
    beats: SHORT_BEATS,
});
const FULL_SKELETON: Skeleton = parseSkeleton({
    kind: "full",
    beats: FULL_BEATS,
});

const SCENARIO = scenarioInputSchema.parse({
    slug: "new-sibling",
    category: "family-changes",
    title: "A new baby is coming",
    blurb: "For the weeks before and after a new sibling arrives, when a child is working out whether there is still room for them.",
    ageBands: ["2-4", "5-7", "8-10"],
    sensitive: false,
});

/**
 * Three required questions and one optional one. Only required keys are
 * referenced by a Variant that has no fallback: an unanswered optional
 * question is a missing engine variable, and a Beat whose only Variant
 * references it becomes unsatisfiable at `story.start`.
 */
const QUESTIONS = intakeQuestionsSchema.parse([
    {
        key: "babyName",
        label: "What will the baby be called? (Or what are you calling them for now?)",
        type: "text",
        required: true,
    },
    {
        key: "dueDate",
        label: "When is the baby due, or when did they arrive?",
        type: "date",
        required: true,
    },
    {
        key: "feeling",
        label: "How is your child reacting, most of the time?",
        type: "select",
        required: true,
        options: [
            "excited",
            "worried",
            "jealous",
            "clingy",
            "angry",
            "quiet about it",
        ],
    },
    {
        key: "bigChange",
        label: "Is anything else changing at the same time? (A new room, a new school)",
        type: "text",
        required: false,
    },
]);

/* ------------------------------------------------------------ dry run */

/**
 * The poorest Profile a Scenario must still serve: no World Details at all.
 *
 * Every optional detail is absent on purpose. A Beat whose only Variant
 * leans on `{{comfortObject}}` is satisfiable for a Child who has one and
 * broken for one who does not, and the Guardian meets that as a failed
 * `story.start` rather than as anything an author would recognise.
 */
function bareProfile(ageBand: AgeBand): EngineProfile {
    return {
        name: "Test",
        pronouns: "they/them",
        ageBand,
        readingLevel: "early_reader",
        familyStructure: "one parent",
        worldDetails: {},
    };
}

/** Only the REQUIRED answers: an optional question may go unanswered. */
const MINIMAL_ANSWERS: IntakeAnswers = Object.fromEntries(
    QUESTIONS.filter((question) => question.required).map((question) => [
        question.key,
        question.type === "boolean"
            ? true
            : question.type === "date"
              ? "2026-04-10"
              : question.type === "select"
                ? (question.options?.[0] as string)
                : "Test",
    ]),
);

/**
 * Plans every Beat for every Age Band before anything is written.
 *
 * `story.start` dry-runs the plan too, so an unsatisfiable Beat IS caught —
 * but it is caught in front of a Guardian, by which point the content is
 * live. The same check here makes it an authoring error instead.
 */
function assertSatisfiable(kind: SkeletonKind, skeleton: Skeleton) {
    for (const ageBand of AGE_BANDS) {
        try {
            buildPagePlan(skeleton, bareProfile(ageBand), MINIMAL_ANSWERS);
        } catch (error) {
            throw new Error(
                `The ${kind} Skeleton cannot be planned for Age Band ${ageBand}: ${
                    (error as Error).message
                }\n  Every Variant must reference each of its Beat's requiredVariables, and may only reference variables a Profile or a required Intake answer actually supplies.`,
            );
        }
    }
    console.log(`· ${kind} skeleton plans for every Age Band`);
}

/* --------------------------------------------------------------- seeding */

const db = createDb({ DATABASE_URL: ENV.DATABASE_URL });

async function upsertScenario() {
    const [existing] = await db
        .select()
        .from(scenario)
        .where(eq(scenario.slug, SCENARIO.slug))
        .limit(1);

    if (existing) {
        await db
            .update(scenario)
            .set({ ...SCENARIO, intakeQuestions: QUESTIONS })
            .where(eq(scenario.id, existing.id));
        console.log(`· scenario "${SCENARIO.slug}" updated`);
        return existing.id;
    }

    const [row] = await db
        .insert(scenario)
        .values({ ...SCENARIO, intakeQuestions: QUESTIONS })
        .returning();
    if (!row) throw new Error("the scenario insert returned nothing");
    console.log(`+ scenario "${SCENARIO.slug}" created`);
    return row.id;
}

/**
 * Ensures one live Skeleton of a kind.
 *
 * A live version is immutable and a Story pins the version it was generated
 * from, so an existing live version is never touched — the run says so and
 * moves on. Editing seeded content means authoring a new version through
 * `scenario.authorSkeleton`, which is the real workflow.
 */
async function ensureLiveSkeleton(
    scenarioId: string,
    kind: SkeletonKind,
    content: Skeleton,
) {
    const live = await db
        .select({ id: skeletonVersion.id, version: skeletonVersion.version })
        .from(skeletonVersion)
        .where(
            and(
                eq(skeletonVersion.scenarioId, scenarioId),
                eq(skeletonVersion.kind, kind),
                eq(skeletonVersion.status, "live"),
            ),
        )
        .limit(1);

    if (live[0]) {
        console.log(
            `· ${kind} skeleton v${live[0].version} is already live — left untouched (live versions are immutable)`,
        );
        return;
    }

    const all = await db
        .select({ version: skeletonVersion.version })
        .from(skeletonVersion)
        .where(
            and(
                eq(skeletonVersion.scenarioId, scenarioId),
                eq(skeletonVersion.kind, kind),
            ),
        );
    const next = Math.max(0, ...all.map((row) => row.version)) + 1;
    const now = new Date();

    await db.insert(skeletonVersion).values({
        scenarioId,
        kind,
        version: next,
        content,
        status: "live",
        reviewedBy: REVIEWER,
        reviewedAt: now,
        sampleApprovedAt: now,
        sampleNotes: SAMPLE_NOTES,
    });
    console.log(
        `+ ${kind} skeleton v${next} authored and taken live (${content.beats.length} beats)`,
    );
}

async function main() {
    // Before the database is touched: a Skeleton that cannot be planned is
    // not content that should reach the catalogue at all.
    assertSatisfiable("short", SHORT_SKELETON);
    assertSatisfiable("full", FULL_SKELETON);

    const scenarioId = await upsertScenario();
    await ensureLiveSkeleton(scenarioId, "short", SHORT_SKELETON);
    await ensureLiveSkeleton(scenarioId, "full", FULL_SKELETON);

    // Both kinds live is the condition `scenario.goLive` enforces; only then
    // does the Scenario appear in `scenario.list`.
    await db
        .update(scenario)
        .set({ liveAt: new Date() })
        .where(eq(scenario.id, scenarioId));
    console.log(`+ scenario "${SCENARIO.slug}" is live in the catalogue`);
    console.log("\nSeeded. /stories/new now reads the real catalogue.");
}

// Not a top-level await: this package is CommonJS, so the runner would
// refuse one. The exit code is what a CI step or a frustrated rerun reads.
main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
