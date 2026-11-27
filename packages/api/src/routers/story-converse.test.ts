import { generationEvent } from "@bramble/db/schema/generation";
import { scenario, skeletonVersion, story } from "@bramble/db/schema/story";
import { situationSignal } from "@bramble/db/schema/story";
import type { Skeleton } from "@bramble/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";

/**
 * E17.1 (revised) — the front door is a conversation, through the one seam:
 * the tRPC caller. The pure half — the threshold, what counts as heard, when
 * a conversation is over — is specified in `packages/story`; here we assert
 * what a Guardian observes across turns.
 *
 * The thing these tests are really guarding is ADR 0006. A conversation is a
 * wider input surface than a single box, so the assertions that matter most
 * are the ones about what the agent is *not* allowed to do: invent a
 * Scenario, claim an answer the parent never gave, or skip the gate on a
 * turn that is not the first.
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
        key: "mood",
        label: "How is she taking it?",
        type: "select",
        required: false,
        options: ["Excited", "Clingy", "Angry"],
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

/** The markers the two prompts carry, for the fake to key on. */
const TURN_KEY = "Scenarios you may choose from:";
const PREFILL_KEY = "Questions the Scenario asks:";

describe("story router — the Conversation (E17.1 revised)", () => {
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

    async function createChild() {
        const view = await h.caller.child.create(PROFILE);
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    /**
     * One agent turn, pinned: the moderation verdict on this turn's words,
     * the agent's ranking and reply, and — for a turn that lands on a
     * Scenario whose questions were not the ones in play — what re-reading
     * the whole Situation against the right questions finds. That last one
     * defaults to nothing found, which is what the first turn of a short
     * opening line really yields.
     */
    function stubTurn(
        said: string,
        turn: {
            candidates: { slug: string; confidence: number }[];
            answers?: Record<string, unknown>;
            reply: string;
            enough?: boolean;
        },
        reread: Record<string, unknown> = {},
    ) {
        h.ai.stubText(said, ALLOW); // input moderation on this turn's words
        h.ai.stubText(TURN_KEY, turn);
        h.ai.stubText(PREFILL_KEY, reread);
    }

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness();
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
        school = await createLiveScenario("A new school", "converse-school");
        dark = await createLiveScenario("The dark", "converse-dark");
    });

    it("asks a question back when the Scenario is clear but the Intake is not", async () => {
        const child = await createChild();
        const said = "Ayla starts at a new school on Monday";
        stubTurn(said, {
            candidates: [
                { slug: school.slug, confidence: 0.93 },
                { slug: dark.slug, confidence: 0.05 },
            ],
            reply: "That's a big week. What is she most worried about?",
        });

        const result = await h.caller.story.converse({
            childId: child.id,
            transcript: [{ role: "guardian", text: said }],
        });

        expect(result.outcome).toBe("asking");
        if (result.outcome !== "asking") return;
        expect(result.reply).toContain("worried about");
        expect(result.leadingSlug).toBe(school.slug);
        // The required question is what is outstanding; it is never a form.
        expect(result.outstanding.map((q) => q.key)).toContain("worry");
    });

    it("carries what was heard across turns and ends on the Blueprint, not a cover", async () => {
        const child = await createChild();
        const first = "Ayla starts at a new school on Monday";
        stubTurn(first, {
            candidates: [{ slug: school.slug, confidence: 0.93 }],
            reply: "What is she most worried about?",
        });
        const opening = await h.caller.story.converse({
            childId: child.id,
            transcript: [{ role: "guardian", text: first }],
        });
        expect(opening.outcome).toBe("asking");
        if (opening.outcome !== "asking") return;

        const second = "That she won't know anyone in the classroom";
        stubTurn(second, {
            candidates: [{ slug: school.slug, confidence: 0.95 }],
            answers: { worry: "not knowing anyone in the classroom" },
            reply: "Thank you — that's enough to go on.",
            enough: true,
        });
        const closed = await h.caller.story.converse({
            childId: child.id,
            transcript: [
                { role: "guardian", text: first },
                { role: "agent", text: opening.reply },
                { role: "guardian", text: second },
            ],
            leadingSlug: opening.leadingSlug,
            answers: opening.answers,
        });

        expect(closed.outcome).toBe("ready");
        if (closed.outcome !== "ready") return;
        expect(closed.scenario.slug).toBe(school.slug);
        expect(closed.answers.worry).toBe(
            "not knowing anyone in the classroom",
        );
        expect(closed.mapping).toMatchObject({
            source: "composer",
            scenarioId: school.id,
            overridden: false,
        });
    });

    it("drops an answer the parent never actually gave in a usable form", async () => {
        const child = await createChild();
        const first = "Ayla starts at a new school on Monday";
        stubTurn(first, {
            candidates: [{ slug: school.slug, confidence: 0.93 }],
            reply: "What is she most worried about?",
        });
        const opening = await h.caller.story.converse({
            childId: child.id,
            transcript: [{ role: "guardian", text: first }],
        });
        if (opening.outcome !== "asking") throw new Error("expected asking");

        const second = "She's nervous about the new classroom";
        stubTurn(second, {
            candidates: [{ slug: school.slug, confidence: 0.95 }],
            answers: {
                worry: "the new classroom",
                // A string, so the schema lets it through — but not a date,
                // which is what `firstDay` is. `acceptHeard` is the second
                // line: an answer the Intake would reject is not an answer,
                // or the Blueprint would show one the parent never gave.
                firstDay: "next week",
            },
            reply: "When does she start?",
        });

        const result = await h.caller.story.converse({
            childId: child.id,
            transcript: [
                { role: "guardian", text: first },
                { role: "agent", text: opening.reply },
                { role: "guardian", text: second },
            ],
            leadingSlug: opening.leadingSlug,
            answers: opening.answers,
        });

        expect(result.outcome).toBe("ready");
        if (result.outcome !== "ready") return;
        expect(result.answers).toEqual({ worry: "the new classroom" });
    });

    it("goes straight to the Blueprint when the opening line already says it all", async () => {
        const child = await createChild();
        const said =
            "Ayla starts at a new school on Monday and she's worried she won't know anyone";
        stubTurn(
            said,
            {
                candidates: [{ slug: school.slug, confidence: 0.94 }],
                reply: "That's clear enough — let me show you the plan.",
            },
            // The first turn has no Scenario yet, so what it already answers
            // is read from the whole Situation once one is settled (17.4).
            { worry: "not knowing anyone" },
        );

        const result = await h.caller.story.converse({
            childId: child.id,
            transcript: [{ role: "guardian", text: said }],
        });

        expect(result.outcome).toBe("ready");
        if (result.outcome !== "ready") return;
        expect(result.answers.worry).toBe("not knowing anyone");
    });

    it("routes a crisis on a later turn, not only the first (17.3, 18.7)", async () => {
        const child = await createChild();
        const first = "Ayla starts at a new school on Monday";
        stubTurn(first, {
            candidates: [{ slug: school.slug, confidence: 0.93 }],
            reply: "What is she most worried about?",
        });
        const opening = await h.caller.story.converse({
            childId: child.id,
            transcript: [{ role: "guardian", text: first }],
        });
        if (opening.outcome !== "asking") throw new Error("expected asking");

        const before = h.ai.textCalls.length;
        const result = await h.caller.story.converse({
            childId: child.id,
            transcript: [
                { role: "guardian", text: first },
                { role: "agent", text: opening.reply },
                {
                    role: "guardian",
                    text: "She keeps saying she wants to hurt herself at bedtime",
                },
            ],
            leadingSlug: opening.leadingSlug,
            answers: opening.answers,
        });

        expect(result.outcome).toBe("routed");
        if (result.outcome !== "routed") return;
        expect(result.resources.length).toBeGreaterThan(0);
        // Crisis Routing is pure and runs first: the turn never reached a model.
        expect(h.ai.textCalls.length).toBe(before);

        const stories = await h.db
            .select()
            .from(story)
            .where(eq(story.childId, child.id));
        expect(stories).toHaveLength(0);
    });

    it("hands over to the shelf and records the gap when the conversation cannot land", async () => {
        const child = await createChild();
        const turns = [
            "Something is up with Ayla and I can't put my finger on it",
            "She's just off",
            "Hard to say really",
            "I don't know",
            "Honestly I have no idea",
        ];
        const transcript: { role: "guardian" | "agent"; text: string }[] = [];
        let leadingSlug: string | null | undefined = null;
        let answers: Record<string, string | boolean> = {};
        let last: Awaited<ReturnType<typeof h.caller.story.converse>> | null =
            null;

        for (const said of turns) {
            stubTurn(said, {
                candidates: [
                    { slug: school.slug, confidence: 0.3 },
                    { slug: dark.slug, confidence: 0.25 },
                ],
                reply: "Can you tell me a bit more?",
            });
            transcript.push({ role: "guardian", text: said });
            last = await h.caller.story.converse({
                childId: child.id,
                transcript,
                leadingSlug,
                answers,
            });
            if (last.outcome === "asking") {
                leadingSlug = last.leadingSlug;
                answers = last.answers;
                transcript.push({ role: "agent", text: last.reply });
            }
        }

        expect(last?.outcome).toBe("stuck");
        if (last?.outcome !== "stuck") return;
        expect(last.best.slug).toBe(school.slug);
        expect(last.alternatives.map((a) => a.slug)).toEqual([dark.slug]);

        // The gap is a content-ops signal, kept verbatim with no Child
        // reference — exactly as an uncertain Mapping records one (17.8).
        const signals = await h.db.select().from(situationSignal);
        const mine = signals.filter((row) =>
            row.situationText.includes("put my finger on it"),
        );
        expect(mine.length).toBeGreaterThan(0);
        expect(mine[0]).not.toHaveProperty("childId");
    });

    it("leaves one audit row per turn (12.9)", async () => {
        const child = await createChild();
        const said = "Ayla starts at a new school on Monday";
        stubTurn(said, {
            candidates: [{ slug: school.slug, confidence: 0.93 }],
            reply: "What is she most worried about?",
        });
        await h.caller.story.converse({
            childId: child.id,
            transcript: [{ role: "guardian", text: said }],
        });

        const events = await h.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.childId, child.id));
        const conversation = events.filter(
            (row) => row.kind === "conversation",
        );
        expect(conversation).toHaveLength(1);
        expect(conversation[0]?.outcome).toBe("succeeded");
    });

    it("re-reads the answers against the new Scenario when the lead changes", async () => {
        const child = await createChild();
        const first = "Ayla won't settle at bedtime";
        stubTurn(first, {
            candidates: [{ slug: school.slug, confidence: 0.4 }],
            reply: "What happens at bedtime?",
        });
        const opening = await h.caller.story.converse({
            childId: child.id,
            transcript: [{ role: "guardian", text: first }],
        });
        if (opening.outcome !== "asking") throw new Error("expected asking");
        expect(opening.leadingSlug).toBe(school.slug);

        // The second turn settles it somewhere else entirely. The answers
        // just accepted were checked against the wrong Scenario's questions,
        // so they are re-read from the whole Situation against the right one.
        const second = "She's scared of the dark, she wants the hall light on";
        stubTurn(
            second,
            {
                candidates: [{ slug: dark.slug, confidence: 0.94 }],
                answers: { worry: "the classroom" },
                reply: "That makes sense.",
            },
            { worry: "the dark" },
        );

        const result = await h.caller.story.converse({
            childId: child.id,
            transcript: [
                { role: "guardian", text: first },
                { role: "agent", text: opening.reply },
                { role: "guardian", text: second },
            ],
            leadingSlug: opening.leadingSlug,
            answers: opening.answers,
        });

        expect(result.outcome).toBe("ready");
        if (result.outcome !== "ready") return;
        expect(result.scenario.slug).toBe(dark.slug);
        expect(result.answers.worry).toBe("the dark");
    });

    it("cannot even express a Scenario the catalogue does not contain (ADR 0006)", async () => {
        const child = await createChild();
        const said = "Ayla starts at a new school on Monday";
        h.ai.stubText(said, ALLOW);
        h.ai.stubText(TURN_KEY, {
            candidates: [
                { slug: "a-scenario-we-never-authored", confidence: 0.99 },
            ],
            reply: "Tell me more.",
        });

        // `slug` is an enum of the live catalogue at the schema level, so an
        // invented Scenario is not a value the agent can return at all. It
        // fails as malformed output, long before anything could choose it.
        await expect(
            h.caller.story.converse({
                childId: child.id,
                transcript: [{ role: "guardian", text: said }],
            }),
        ).rejects.toThrow();

        const stories = await h.db
            .select()
            .from(story)
            .where(eq(story.childId, child.id));
        expect(stories).toHaveLength(0);
    });
});
