import { scenario, skeletonVersion } from "@bramble/db/schema/story";
import type { Skeleton } from "@bramble/story";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * E17.5 (revised) — the Blueprint is written, not looked up.
 *
 * The Conversation settles *which* Scenario a night belongs to; `story.plan`
 * writes what the book will do for *this* child, and that is what the
 * Guardian confirms. These assert what a Guardian observes through the one
 * seam, and above all what the composing agent is still not allowed to do:
 * invent, drop or reorder a Beat, write past a Child's Sensitivities, or
 * reach generation with a line nobody confirmed.
 */

const bands = (guidance: string, id = "v1") =>
    Object.fromEntries(
        ["2-4", "5-7", "8-10"].map((band) => [band, [{ id, guidance }]]),
    ) as Skeleton["beats"][number]["variants"];

const BEAT_IDS = [
    "opening",
    "worry",
    "tool",
    "tries",
    "manages",
    "close",
] as const;

const SKELETON: Skeleton = {
    kind: "short",
    beats: [
        {
            id: "opening",
            requiredVariables: ["childName"],
            variants: bands("{{childName}} wakes up. {{slot:narration}}"),
        },
        {
            id: "worry",
            requiredVariables: ["childName", "worry"],
            variants: bands(
                "{{childName}} worries about {{worry}}. {{slot:narration}}",
            ),
        },
        ...["tool", "tries", "manages", "close"].map((id) => ({
            id,
            requiredVariables: ["childName"],
            variants: bands(`{{childName}} ${id}. {{slot:narration}}`),
        })),
    ],
};

/** Three is the fewest a Scenario may author (`intakeQuestionsSchema`). */
const INTAKE_QUESTIONS = [
    { key: "worry", label: "What is the worry?", type: "text", required: true },
    {
        key: "firstDay",
        label: "When is the first day?",
        type: "date",
        required: false,
    },
    {
        key: "excited",
        label: "Is there any excitement too?",
        type: "boolean",
        required: false,
    },
];

const PROFILE = {
    name: "Ayla",
    ageBand: "5-7",
    readingLevel: "early_reader",
    pronouns: "she/her",
    familyStructure: "single_parent",
    appearance: {
        skinTone: "light brown",
        hairColour: "black",
        hairTexture: "curly",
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
    worldDetails: {},
} as const;

const ALLOW = { allowed: true, reason: null };
const DENY = { allowed: false, reason: "inappropriate" };

/** The marker the composing prompt carries, for the fake to key on. */
const PLAN_KEY = "Write one line for each, by id";

/** A full composition: one line per Beat, in the Skeleton's own order. */
function wholePlan(prefix = "Ayla") {
    return {
        beats: BEAT_IDS.map((beatId) => ({
            beatId,
            line: `${prefix} — ${beatId} — composed.`,
        })),
    };
}

describe("story router — composing the Blueprint (E17.5 revised)", () => {
    let h: AuthedHarness;
    let school: { id: string; slug: string };

    async function createLiveScenario(title: string, prefix: string) {
        const id = crypto.randomUUID();
        const slug = `${prefix}-${id.slice(0, 8)}`;
        await h.db.insert(scenario).values({
            id,
            slug,
            category: "fears",
            title,
            blurb: `For a child facing ${title.toLowerCase()}.`,
            ageBands: ["2-4", "5-7", "8-10"],
            intakeQuestions: INTAKE_QUESTIONS,
            liveAt: new Date(),
        });
        await h.db.insert(skeletonVersion).values({
            id: crypto.randomUUID(),
            scenarioId: id,
            kind: "short",
            version: 1,
            content: SKELETON,
            status: "live",
        });
        return { id, slug };
    }

    async function createChild(
        overrides: Partial<typeof PROFILE> = {},
    ): Promise<{ id: string }> {
        const view = await h.caller.child.create({ ...PROFILE, ...overrides });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    /** What a Guardian who talked their way here sends. */
    const transcript = [
        { role: "guardian" as const, text: "Ayla starts a new school Monday" },
        { role: "agent" as const, text: "What worries her most?" },
        { role: "guardian" as const, text: "Not knowing anyone" },
    ];

    const planInput = (childId: string) => ({
        childId,
        scenarioId: school.id,
        kind: "short" as const,
        intakeAnswers: { worry: "not knowing anyone" },
        transcript,
    });

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness({
            jobHandlers: {
                "story/generate": (payload, step) =>
                    runGenerateStory(
                        {
                            db: h.db,
                            ai: h.context.ai,
                            cache: h.context.cache,
                            storage: h.context.storage,
                        },
                        payload,
                        step,
                        2,
                    ),
            },
        });
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
        school = await createLiveScenario("A new school", "plan-school");
    });

    it("writes a plan for this child rather than printing the authored one", async () => {
        const child = await createChild();
        h.ai.stubText(PLAN_KEY, wholePlan());

        const result = await h.caller.story.plan(planInput(child.id));

        expect(result.blueprint.composed).toBe(true);
        expect(result.blueprint.arc.map((step) => step.line)).toEqual(
            BEAT_IDS.map((beatId) => `Ayla — ${beatId} — composed.`),
        );
        expect(result.composed).toHaveLength(BEAT_IDS.length);
        // The Guardian's own words reached the agent, not a summary of them.
        const call = h.ai.textCalls.find((entry) =>
            entry.prompt.includes(PLAN_KEY),
        );
        expect(call?.prompt).toContain("Not knowing anyone");
    });

    it("cannot reorder the arc, whatever order it answers in", async () => {
        const child = await createChild();
        h.ai.stubText(PLAN_KEY, {
            beats: [...wholePlan().beats].reverse(),
        });

        const result = await h.caller.story.plan(planInput(child.id));

        // The Skeleton's order, not the agent's (ADR 0006).
        expect(result.blueprint.arc.map((step) => step.beatId)).toEqual([
            ...BEAT_IDS,
        ]);
        expect(result.blueprint.arc[0]?.line).toBe(
            "Ayla — opening — composed.",
        );
    });

    it("cannot invent a Beat the Skeleton does not have", async () => {
        const child = await createChild();
        h.ai.stubText(PLAN_KEY, {
            beats: [
                ...wholePlan().beats.slice(1),
                { beatId: "a-beat-nobody-authored", line: "Invented." },
            ],
        });

        const result = await h.caller.story.plan(planInput(child.id));

        // An invented Beat is not expressible, so the whole composition is
        // refused at the schema and the authored arc stands. A Guardian is
        // never shown a line about a page that does not exist.
        expect(JSON.stringify(result.blueprint)).not.toContain("Invented.");
        expect(result.blueprint.arc.map((step) => step.beatId)).toEqual([
            ...BEAT_IDS,
        ]);
        expect(result.blueprint.composed).toBe(false);
    });

    it("never shows a line that names one of this Child's Sensitivities", async () => {
        const child = await createChild();
        await h.caller.child.update({
            childId: child.id,
            sensitivities: {
                topicsToAvoid: ["hospital"],
                wordsToAvoid: [],
                knownTriggers: [],
            },
        });
        h.ai.stubText(PLAN_KEY, {
            beats: BEAT_IDS.map((beatId) => ({
                beatId,
                line:
                    beatId === "tool"
                        ? "Ayla remembers the hospital visit."
                        : `Ayla — ${beatId} — composed.`,
            })),
        });

        const result = await h.caller.story.plan(planInput(child.id));

        const tool = result.blueprint.arc.find(
            (step) => step.beatId === "tool",
        );
        expect(tool?.source).toBe("authored");
        expect(JSON.stringify(result.blueprint.arc)).not.toContain("hospital");
        // And the Guardian still gets a complete plan, not a hole in one.
        expect(result.blueprint.arc).toHaveLength(BEAT_IDS.length);
        expect(result.composed).toHaveLength(BEAT_IDS.length - 1);
    });

    it("is still a Blueprint when the agent cannot be reached", async () => {
        const child = await createChild();
        h.ai.failNext(PLAN_KEY, "invalid_request");

        const result = await h.caller.story.plan(planInput(child.id));

        expect(result.blueprint.composed).toBe(false);
        expect(result.composed).toEqual([]);
        expect(result.blueprint.arc).toHaveLength(BEAT_IDS.length);
        expect(result.blueprint.arc[0]?.line).toContain("wakes up");
    });

    it("gates a Guardian's correction exactly as a Conversation turn is gated", async () => {
        const child = await createChild();
        const instruction = "Make the whole thing about hating her classmates";
        h.ai.stubText(instruction, DENY);

        await expect(
            h.caller.story.plan({
                ...planInput(child.id),
                revision: {
                    instruction,
                    current: [{ beatId: "opening", line: "Ayla wakes." }],
                },
            }),
        ).rejects.toThrow();
    });

    it("rewrites the whole plan from a correction the Guardian reads back", async () => {
        const child = await createChild();
        const instruction = "Gentler at the end";
        h.ai.stubText(instruction, ALLOW);
        h.ai.stubText(PLAN_KEY, wholePlan("Gently, Ayla"));

        const result = await h.caller.story.plan({
            ...planInput(child.id),
            revision: {
                instruction,
                current: [{ beatId: "opening", line: "Ayla wakes up afraid." }],
            },
        });

        expect(result.blueprint.arc[0]?.line).toContain("Gently, Ayla");
        const call = h.ai.textCalls.find((entry) =>
            entry.prompt.includes(PLAN_KEY),
        );
        // The agent is shown both the correction and the plan it corrects.
        expect(call?.prompt).toContain(instruction);
        expect(call?.prompt).toContain("Ayla wakes up afraid.");
    });

    it("plans a template Blueprint with no conversation behind it", async () => {
        const child = await createChild();
        h.ai.stubText(PLAN_KEY, wholePlan());

        const result = await h.caller.story.plan({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "not knowing anyone" },
        });

        expect(result.blueprint.composed).toBe(true);
        expect(result.blueprint.scenario.source).toBe("catalogue");
    });

    it("carries the confirmed plan into the Story and into the page it plans", async () => {
        const child = await createChild();
        h.ai.stubText(PLAN_KEY, wholePlan());
        const planned = await h.caller.story.plan(planInput(child.id));

        const started = await h.caller.story.start({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "not knowing anyone" },
            situation: "Ayla starts a new school Monday",
            composed: planned.composed,
        });

        // Frozen at start: the record of what was confirmed, not a re-derivation.
        expect(started.blueprint?.arc.map((step) => step.line)).toEqual(
            planned.blueprint.arc.map((step) => step.line),
        );

        stubSafeGeneration();
        await h.caller.story.generate({
            childId: child.id,
            storyId: started.id,
        });

        const after = await h.caller.story.get({
            childId: child.id,
            storyId: started.id,
        });
        expect(after.status).toBe("ready_for_review");

        /**
         * The whole point of composing: the plan the Guardian confirmed is
         * what each page is written against. A plan that only decorated the
         * confirmation screen would not appear here at all.
         */
        const pageCalls = h.ai.textCalls.filter((entry) =>
            entry.prompt.includes("Page text:"),
        );
        expect(pageCalls).toHaveLength(BEAT_IDS.length);
        expect(pageCalls[0]?.prompt).toContain("Ayla — opening — composed.");
        // And each page is steered by its own line, never another page's.
        expect(pageCalls[0]?.prompt).not.toContain("— close — composed.");
    });

    /** Everything after the plan: the gate, the pages, the title, the letter. */
    function stubSafeGeneration() {
        h.ai.stubText("not knowing anyone", ALLOW);
        h.ai.stubText("the title and the dedication", {
            title: "Ayla Goes In",
            dedication: "For Ayla.",
        });
        h.ai.stubText("Ayla Goes In", ALLOW);
        h.ai.stubText("Parent Letter", {
            whatItDoes: "Explains.",
            howToUse: "Read it.",
            promptOne: "One?",
            promptTwo: "Two?",
            promptThree: "Three?",
        });
        h.ai.stubText("Explains.", ALLOW);
        const beats = [
            "wakes up",
            "worries about not knowing anyone",
            "tool",
            "tries",
            "manages",
            "close",
        ];
        beats.forEach((beat, index) => {
            const narration = `SAFE-PAGE-${index + 1}`;
            h.ai.stubText(`${beat}. {{slot:`, { narration });
            h.ai.stubText(narration, ALLOW);
        });
    }
});
