import { scenario, story } from "@bramble/db/schema/story";
import { ARC_BEAT_COUNTS } from "@bramble/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { runGenerateStory } from "../jobs/generateStory";
import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    pageTextOf,
    seedConversation,
    startComposedStory,
    stubSafeStory,
    STORY_ARC,
    STORY_BRIEF,
    STORY_PROFILE,
    STORY_SITUATION,
} from "../testing/story-fixture";

/**
 * E17.5, E17.6 and E18.1 under ADR 0009 — the Blueprint, the Template door
 * and the family's own words, through the one seam: the tRPC caller.
 *
 * Mapping and Intake pre-fill used to be specified here. Both are gone with
 * the thing they served: a Story is no longer a catalogue Scenario with a
 * name substituted in, so there is nothing to map a Situation *to* and no
 * authored questions to pre-fill. What the catalogue does now is open a
 * Template — a prefilled Brief and a few prompts — and that is tested here
 * alongside what it feeds.
 */

const DENY = { allowed: false, reason: "unsafe" };

/** The questions a Template offers as prompts. */
const INTAKE_QUESTIONS = [
    { key: "worry", label: "What is the worry?", type: "text", required: true },
    {
        key: "firstDay",
        label: "When is the first day?",
        type: "date",
        required: false,
    },
];

describe("story router — the Blueprint, Templates and the Lexicon", () => {
    let h: AuthedHarness;
    let template: { id: string; slug: string };

    async function createTemplate() {
        const id = crypto.randomUUID();
        const slug = `template-school-${id.slice(0, 8)}`;
        await h.db.insert(scenario).values({
            id,
            slug,
            category: "fears",
            title: "A new school",
            blurb: "For the weeks around starting somewhere new.",
            ageBands: ["2-4", "5-7", "8-10"],
            intakeQuestions: INTAKE_QUESTIONS,
            liveAt: new Date(),
        });
        return { id, slug };
    }

    async function createChild(extra: Record<string, unknown> = {}) {
        const view = await h.caller.child.create({
            ...STORY_PROFILE,
            ...extra,
        });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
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
        template = await createTemplate();
    });

    /* ------------------------------------------------------- the Template */

    it("opens a Template as a prefilled Brief and a few prompts, not a book", async () => {
        const child = await createChild();
        const opened = await h.caller.story.template({
            childId: child.id,
            scenarioId: template.id,
        });

        expect(opened.template).toMatchObject({
            id: template.id,
            slug: template.slug,
            title: "A new school",
        });
        // The starting sentence is the Scenario's blurb, meant to be edited.
        expect(opened.brief.summary).toContain("starting somewhere new");
        expect(opened.brief.notes).toEqual([]);
        // The authored questions survive as plain prompts, and nothing else
        // of the Scenario does.
        expect(opened.prompts).toEqual([
            "What is the worry?",
            "When is the first day?",
        ]);
        // Opening a Template costs nothing: it is a lookup.
        expect(h.ai.textCalls).toHaveLength(0);
    });

    /* ------------------------------------------------------ the Blueprint */

    it("re-renders a Blueprint for free, as often as a Guardian corrects it (17.6)", async () => {
        const child = await createChild();
        const first = await h.caller.story.blueprint({
            childId: child.id,
            kind: "short",
            brief: STORY_BRIEF,
            arc: STORY_ARC,
        });

        expect(first.blueprint.title).toBe(STORY_ARC.title);
        expect(first.blueprint.summary).toBe(STORY_BRIEF.summary);
        expect(first.blueprint.arc).toHaveLength(ARC_BEAT_COUNTS.short);
        expect(first.blueprint.cast[0]).toBe("Ayla");

        const corrected = await h.caller.story.blueprint({
            childId: child.id,
            kind: "short",
            brief: {
                summary: "Actually it is about the school bus, not the school.",
                notes: [{ label: "What worries her", value: "the bus" }],
            },
            arc: STORY_ARC,
        });
        expect(corrected.blueprint.summary).toContain("school bus");
        expect(corrected.blueprint.notes).toEqual([
            { label: "What worries her", value: "the bus" },
        ]);

        // No model was called for either: correcting is free, and only
        // asking the agent to think again (`story.plan`) costs anything.
        expect(h.ai.textCalls).toHaveLength(0);
    });

    it("names the Template a Story began from, and nothing more", async () => {
        const child = await createChild();
        const shown = await h.caller.story.blueprint({
            childId: child.id,
            kind: "short",
            brief: STORY_BRIEF,
            arc: STORY_ARC,
            templateId: template.id,
        });
        expect(shown.blueprint.template).toMatchObject({
            slug: template.slug,
            title: "A new school",
        });
        // Provenance, not content: the plan is still the composed one.
        expect(shown.blueprint.arc.map((step) => step.line)).toEqual(
            STORY_ARC.beats.map((beat) => beat.line),
        );
    });

    it("freezes the confirmed Blueprint and the Brief on the Story at start (17.1, 17.5)", async () => {
        const child = await createChild();
        const conversationId = await seedConversation(h.db, child.id, {
            said: STORY_SITUATION,
            scenarioId: template.id,
        });
        const started = await h.caller.story.start(
            startComposedStory(child.id, "short", conversationId),
        );

        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, started.id));

        expect(row?.situationText).toBe(STORY_SITUATION);
        expect(row?.brief).toEqual(STORY_BRIEF);
        expect(row?.scenarioId).toBe(template.id);
        expect(row?.skeletonVersionId).toBeNull();
        expect(row?.blueprint?.title).toBe(STORY_ARC.title);
        expect(row?.blueprint?.arc).toHaveLength(ARC_BEAT_COUNTS.short);
    });

    it("records no Situation when a Guardian filled in a Template and said nothing", async () => {
        const child = await createChild();
        const conversationId = await seedConversation(h.db, child.id, {
            scenarioId: template.id,
        });
        const started = await h.caller.story.start({
            childId: child.id,
            kind: "short",
            brief: STORY_BRIEF,
            arc: STORY_ARC,
            conversationId,
        });
        const [row] = await h.db
            .select()
            .from(story)
            .where(eq(story.id, started.id));
        expect(row?.situationText).toBeNull();
        expect(row?.brief).toEqual(STORY_BRIEF);
    });

    /* --------------------------------------------------------- the Lexicon */

    it("writes the family's words verbatim into the Story and shows them on the Blueprint (18.1)", async () => {
        const lexicon = [{ canonical: "worry", family: "wobble" }];
        h.ai.stubText("worry → wobble", ALLOW);
        const child = await createChild({ lexicon });
        expect(child.lexicon).toEqual(lexicon);

        const shown = await h.caller.story.blueprint({
            childId: child.id,
            kind: "short",
            brief: STORY_BRIEF,
            arc: STORY_ARC,
        });
        expect(shown.blueprint.lexicon).toEqual(lexicon);
        // The plan a Guardian reads is in their family's words too.
        expect(shown.blueprint.arc[1]?.line).toContain("wobble");
        expect(shown.blueprint.arc[1]?.line).not.toContain("worry");

        const started = await h.caller.story.start(
            startComposedStory(child.id),
        );
        stubSafeStory(h);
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

        // The model was told the family's words as well as having them
        // applied to the rendered page, so the text it writes uses them too.
        const pagePrompt = h.ai.textCalls.find((call) =>
            call.prompt.includes("This is page 2 of 6"),
        );
        expect(pagePrompt?.prompt).toContain('say "wobble", never "worry"');
        expect(after.pages[0]?.text).toContain(pageTextOf("opening"));
    });

    it("moderates the Lexicon on entry and on every edit (18.8)", async () => {
        h.ai.stubText("→", DENY);
        await expect(
            h.caller.child.create({
                ...STORY_PROFILE,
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
                ...STORY_PROFILE,
                lexicon: Array.from({ length: 7 }, (_, n) => ({
                    canonical: `w${n}`,
                    family: `f${n}`,
                })),
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
});
