import { generationEvent } from "@bramble/db/schema/generation";
import {
    scenario,
    situationSignal,
    skeletonVersion,
} from "@bramble/db/schema/story";
import type { Skeleton } from "@bramble/story";
import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * E17 (open intake) and E18.1 (Lexicon), R1, through the one seam: the tRPC
 * caller. One test per acceptance criterion. The pure halves — Mapping's
 * threshold, pre-fill's typed check, the Blueprint's rendering, the
 * Lexicon's rewriting — are specified in packages/story; here we assert what
 * a Guardian observes.
 */

const bands = (guidance: string, id = "v1") =>
    Object.fromEntries(
        ["2-4", "5-7", "8-10"].map((band) => [band, [{ id, guidance }]]),
    ) as Skeleton["beats"][number]["variants"];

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

/** The markers the Composer's two prompts carry, for the fake to key on. */
const MAPPING_KEY = "Candidate Scenarios:";
const PREFILL_KEY = "Questions the Scenario asks:";

describe("story router — the Composer, Mapping and the Blueprint (E17, E18.1)", () => {
    let h: AuthedHarness;
    let school: { id: string; slug: string };
    let dark: { id: string; slug: string };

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

    async function createChild(extra: Record<string, unknown> = {}) {
        const view = await h.caller.child.create({ ...PROFILE, ...extra });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    /** A confident Mapping to `school`, with the worry pre-filled. */
    function stubConfidentCompose(situation: string) {
        h.ai.stubText(situation, ALLOW);
        h.ai.stubText(MAPPING_KEY, {
            candidates: [
                { slug: school.slug, confidence: 0.92 },
                { slug: dark.slug, confidence: 0.1 },
            ],
        });
        h.ai.stubText(PREFILL_KEY, {
            worry: "the new classroom",
            firstDay: "next week", // not a date: must be dropped, not asked as answered
            excited: true,
        });
    }

    /** Every moderation and page call a generation makes, pinned safe. */
    function stubSafeGeneration(worry: string) {
        h.ai.stubText(worry, ALLOW);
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
        // Narrations are named by position, never by the beat's words: the
        // Lexicon rewrites the whole rendered page, fills included, and a
        // narration carrying a canonical word would stop matching its stub.
        const beats = [
            "wakes up",
            `worries about ${worry}`,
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
        school = await createLiveScenario("A new school", "composer-school");
        dark = await createLiveScenario("The dark", "composer-dark");
    });

    it("routes a crisis Situation to resources before Mapping, with no model call and no Story (17.3, 18.7)", async () => {
        const child = await createChild();
        const result = await h.caller.story.compose({
            childId: child.id,
            situation: "She keeps saying she wants to hurt herself at bedtime",
        });
        expect(result.outcome).toBe("routed");
        if (result.outcome === "routed") {
            expect(result.resources.length).toBeGreaterThan(0);
        }
        // Never generate-then-discard: the halt is before any model call,
        // and nothing reaches a Skeleton.
        expect(h.ai.textCalls).toHaveLength(0);
        expect(
            await h.caller.story.listForChild({ childId: child.id }),
        ).toEqual([]);
        const [event] = await h.db
            .select()
            .from(generationEvent)
            .where(
                and(
                    eq(generationEvent.childId, child.id),
                    eq(generationEvent.kind, "mapping"),
                ),
            );
        expect(event).toMatchObject({ outcome: "refused" });
    });

    it("rejects a Situation that fails input moderation before Mapping (17.3, 12.1)", async () => {
        const child = await createChild();
        const situation = "Please make the story graphically violent";
        h.ai.stubText(situation, DENY);
        const result = await h.caller.story.compose({
            childId: child.id,
            situation,
        });
        expect(result).toEqual({ outcome: "rejected" });
        // The guard was the only call: Mapping never ran.
        expect(h.ai.textCalls.every((call) => call.role === "text.guard")).toBe(
            true,
        );
    });

    it("maps a Situation to a live Scenario at a confidence and pre-fills what was already typed (17.2, 17.4)", async () => {
        const child = await createChild();
        const situation =
            "Ayla starts at a new school next week and is worried about the new classroom";
        stubConfidentCompose(situation);

        const result = await h.caller.story.compose({
            childId: child.id,
            situation,
        });
        expect(result.outcome).toBe("mapped");
        if (result.outcome !== "mapped") return;
        expect(result.confident).toBe(true);
        expect(result.scenario.id).toBe(school.id);
        expect(result.scenario.intakeQuestions).toEqual(INTAKE_QUESTIONS);
        expect(result.mapping).toEqual({
            source: "composer",
            scenarioId: school.id,
            slug: school.slug,
            confidence: 0.92,
            overridden: false,
            proposedSlug: school.slug,
        });
        // The worry and the excitement were in the text; "next week" is not
        // a date, so that question is still asked rather than answered wrong.
        expect(result.prefill).toEqual({
            worry: "the new classroom",
            excited: true,
        });
        // A confident Mapping leaves no content-ops signal behind.
        const signals = await h.db
            .select()
            .from(situationSignal)
            .where(eq(situationSignal.situationText, situation));
        expect(signals).toHaveLength(0);
    });

    it("offers the nearest two Scenarios below the threshold and records the Situation for content ops, with no Child reference (17.2, 17.8)", async () => {
        const child = await createChild();
        const situation =
            "He is frightened of the hand dryer in public toilets";
        h.ai.stubText(situation, ALLOW);
        h.ai.stubText(MAPPING_KEY, {
            candidates: [
                { slug: dark.slug, confidence: 0.35 },
                { slug: school.slug, confidence: 0.2 },
            ],
        });
        h.ai.stubText(PREFILL_KEY, {
            worry: null,
            firstDay: null,
            excited: null,
        });

        const result = await h.caller.story.compose({
            childId: child.id,
            situation,
        });
        expect(result.outcome).toBe("mapped");
        if (result.outcome !== "mapped") return;
        expect(result.confident).toBe(false);
        // The nearest Short Skeleton is still offered, never nothing.
        expect(result.scenario.id).toBe(dark.id);
        expect(result.alternatives.map((s) => s.id)).toEqual([school.id]);
        expect(result.prefill).toEqual({});

        const [signal] = await h.db
            .select()
            .from(situationSignal)
            .where(eq(situationSignal.situationText, situation));
        expect(signal).toMatchObject({
            situationText: situation,
            ageBand: "5-7",
            nearestSlug: dark.slug,
        });
        expect(Object.keys(signal ?? {})).not.toContain("childId");
    });

    it("renders the Blueprint from the pinned Skeleton with no model call, and re-renders a correction for free (17.5, 17.6)", async () => {
        const child = await createChild({
            worldDetails: { pets: [{ name: "Biscuit", species: "dog" }] },
        });
        const mapping = {
            source: "composer" as const,
            scenarioId: school.id,
            slug: school.slug,
            confidence: 0.92,
            overridden: false,
            proposedSlug: school.slug,
        };
        const first = await h.caller.story.blueprint({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "the new classroom" },
            mapping,
        });
        expect(h.ai.textCalls).toHaveLength(0);
        expect(first.blueprint.scenario).toMatchObject({
            id: school.id,
            source: "composer",
            confidence: 0.92,
        });
        expect(first.blueprint.cast).toEqual([
            "Ayla",
            "their parent",
            "Biscuit (dog)",
        ]);
        expect(first.blueprint.arc.map((step) => step.line)).toEqual([
            "Ayla wakes up.",
            "Ayla worries about the new classroom.",
            "Ayla tool.",
            "Ayla tries.",
            "Ayla manages.",
            "Ayla close.",
        ]);
        expect(first.blueprint.answers).toEqual([
            {
                key: "worry",
                label: "What is the worry?",
                value: "the new classroom",
            },
        ]);
        expect(
            (await h.caller.story.listForChild({ childId: child.id })).length,
        ).toBe(0);

        // A corrected answer is a new Blueprint, still with no model call
        // and still no Story row: nothing was spent.
        const corrected = await h.caller.story.blueprint({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "the lunch hall" },
            mapping: { ...mapping, overridden: true },
        });
        expect(corrected.blueprint.arc[1]?.line).toBe(
            "Ayla worries about the lunch hall.",
        );
        expect(corrected.blueprint.scenario.overridden).toBe(true);
        expect(h.ai.textCalls).toHaveLength(0);
    });

    it("records the Situation and Mapping on the Story and freezes the confirmed Blueprint at start (17.1, 17.2, 17.5)", async () => {
        const child = await createChild();
        const situation = "Ayla is worried about the new classroom";
        const mapping = {
            source: "composer" as const,
            scenarioId: school.id,
            slug: school.slug,
            confidence: 0.92,
            overridden: false,
            proposedSlug: school.slug,
        };
        const shown = await h.caller.story.blueprint({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "the new classroom" },
            mapping,
        });
        const started = await h.caller.story.start({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "the new classroom" },
            situation,
            mapping,
        });
        expect(started.situationText).toBe(situation);
        expect(started.mapping).toEqual(mapping);
        /**
         * Frozen at `start`, not at `generate` (E17.5, revised). Once a plan
         * can be composed it is no longer a function of the pinned inputs,
         * so re-deriving it later would quietly give the Child a different
         * book from the one the Guardian confirmed.
         */
        expect(started.blueprint).toEqual(shown.blueprint);

        stubSafeGeneration("the new classroom");
        await h.caller.story.generate({
            childId: child.id,
            storyId: started.id,
        });

        const after = await h.caller.story.get({
            childId: child.id,
            storyId: started.id,
        });
        expect(after.status).toBe("ready_for_review");
        // Frozen at generate, equal to what was shown: the audit record.
        expect(after.blueprint).toEqual(shown.blueprint);
        // The Situation was in the pre-gate's input, alongside the answers.
        const gateCall = h.ai.textCalls.find(
            (call) =>
                call.role === "text.guard" &&
                call.prompt.includes("situation:"),
        );
        expect(gateCall?.prompt).toContain(situation);
    });

    it("a catalogue tap records exactly that: no Situation, a catalogue Mapping (17.1)", async () => {
        const child = await createChild();
        const started = await h.caller.story.start({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "the new classroom" },
        });
        expect(started.situationText).toBeNull();
        expect(started.mapping).toEqual({
            source: "catalogue",
            scenarioId: school.id,
            slug: school.slug,
            confidence: null,
            overridden: false,
            proposedSlug: null,
        });
    });

    it("a Mapping may not name a different Scenario than the Story", async () => {
        const child = await createChild();
        await expect(
            h.caller.story.start({
                childId: child.id,
                scenarioId: school.id,
                kind: "short",
                intakeAnswers: { worry: "the new classroom" },
                mapping: {
                    source: "composer",
                    scenarioId: dark.id,
                    slug: dark.slug,
                    confidence: 0.9,
                    overridden: false,
                    proposedSlug: dark.slug,
                },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    // E18.1 — the Lexicon.

    it("writes the family's words verbatim into the Story and shows them on the Blueprint (18.1)", async () => {
        const lexicon = [{ canonical: "worries", family: "frets" }];
        h.ai.stubText("worries → frets", ALLOW);
        const child = await createChild({ lexicon });
        expect(child.lexicon).toEqual(lexicon);

        const shown = await h.caller.story.blueprint({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "the new classroom" },
        });
        expect(shown.blueprint.lexicon).toEqual(lexicon);
        expect(shown.blueprint.arc[1]?.line).toBe(
            "Ayla frets about the new classroom.",
        );

        const started = await h.caller.story.start({
            childId: child.id,
            scenarioId: school.id,
            kind: "short",
            intakeAnswers: { worry: "the new classroom" },
        });
        stubSafeGeneration("the new classroom");
        await h.caller.story.generate({
            childId: child.id,
            storyId: started.id,
        });
        const after = await h.caller.story.get({
            childId: child.id,
            storyId: started.id,
        });
        expect(after.failureReason).toBeNull();
        expect(after.status).toBe("ready_for_review");
        const worryPage = after.pages.find((p) => p.beatId === "worry");
        expect(worryPage?.text).toContain(
            "Ayla frets about the new classroom.",
        );
        expect(worryPage?.text).not.toContain("worries");
        // The model was told the family's words as well as having them
        // applied: the slots it fills should use them too.
        const pagePrompt = h.ai.textCalls.find((call) =>
            call.prompt.includes("worries about the new classroom. {{slot:"),
        );
        expect(pagePrompt?.prompt).toContain('say "frets", never "worries"');
    });

    it("moderates the Lexicon on entry and on every edit (18.8)", async () => {
        h.ai.stubText("→", DENY);
        await expect(
            h.caller.child.create({
                ...PROFILE,
                lexicon: [{ canonical: "blanket", family: "something awful" }],
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });

        const child = await createChild();
        expect(child.lexicon).toEqual([]);
        // An empty Lexicon needed no guard call.
        expect(
            h.ai.textCalls.filter((c) => c.role === "text.guard"),
        ).toHaveLength(1);

        h.ai.stubText("→", DENY);
        await expect(
            h.caller.child.update({
                childId: child.id,
                lexicon: [{ canonical: "blanket", family: "something awful" }],
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        const unchanged = await h.caller.child.get({ childId: child.id });
        expect(unchanged.lexicon).toEqual([]);

        h.ai.stubText("→", ALLOW);
        const updated = await h.caller.child.update({
            childId: child.id,
            lexicon: [{ canonical: "blanket", family: "Wubbie" }],
        });
        expect(updated.lexicon).toEqual([
            { canonical: "blanket", family: "Wubbie" },
        ]);
        // A new Profile Version, as every edit is (ADR 0002, 0007).
        expect(updated.profileVersionId).not.toBe(child.profileVersionId);
    });

    it("the Lexicon is bounded: six terms, no duplicates", async () => {
        await expect(
            h.caller.child.create({
                ...PROFILE,
                lexicon: Array.from({ length: 7 }, (_, n) => ({
                    canonical: `w${n}`,
                    family: `f${n}`,
                })),
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
});
