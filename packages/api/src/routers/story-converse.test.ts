import { generationEvent } from "@bramble/db/schema/generation";
import { MAX_GUARDIAN_TURNS } from "@bramble/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import { ALLOW, STORY_PROFILE } from "../testing/story-fixture";

/**
 * E17.1 (revised again; ADR 0009) — the front door is an open conversation,
 * through the one seam: the tRPC caller. The pure half — the budget, what a
 * Brief accepts, when a conversation is over — is specified in
 * `packages/story`; here we assert what a Guardian observes across turns.
 *
 * What these tests guard is the thing that changed. A conversation no longer
 * has to land on a catalogue Scenario, so what matters now is that it
 * genuinely listens to *this* family — the Brief is what they said and not a
 * category — and that opening the door this wide did not drop the gate: it
 * runs on every turn, not just the first.
 */

/** The marker every conversation prompt carries, for the fake to key on. */
const TURN_KEY = "The conversation so far:";

describe("story router — the Conversation (E17.1, ADR 0009)", () => {
    let h: AuthedHarness;
    let childId: string;

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness();
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
        const child = await h.caller.child.create({ ...STORY_PROFILE });
        childId = child.id;
    });

    /** One agent turn: the gate allows, and the agent answers as given. */
    function stubTurn(
        said: string,
        verdict: {
            summary: string;
            notes?: { label: string; value: string }[];
            reply: string;
            enough?: boolean;
        },
    ) {
        h.ai.stubText(said, ALLOW);
        h.ai.stubText(TURN_KEY, verdict);
    }

    const say = (text: string) => ({ role: "guardian" as const, text });
    const said = (text: string) => ({ role: "agent" as const, text });

    it("asks about what the parent actually said, and keeps what it learns", async () => {
        const opening = "Ayla has swimming lessons and she is terrified.";
        stubTurn(opening, {
            summary: "Ayla dreads her Saturday swimming lesson.",
            notes: [{ label: "When", value: "Saturday mornings" }],
            reply: "That sounds hard. What happens on the morning itself?",
        });

        const result = await h.caller.story.converse({
            childId,
            transcript: [say(opening)],
        });

        expect(result.outcome).toBe("asking");
        if (result.outcome !== "asking") return;
        expect(result.reply).toContain("What happens on the morning");
        expect(result.brief.summary).toBe(
            "Ayla dreads her Saturday swimming lesson.",
        );
        expect(result.brief.notes).toEqual([
            { label: "When", value: "Saturday mornings" },
        ]);
        expect(result.turnsLeft).toBe(MAX_GUARDIAN_TURNS - 1);
    });

    it("is not steered by a catalogue: a swimming lesson stays a swimming lesson", async () => {
        // The old Conversation ranked what a parent said against the
        // Scenario catalogue and then asked that Scenario's questions, so a
        // parent describing a swimming lesson could be asked what the baby
        // would be called. Nothing in the prompt offers a list any more.
        const opening = "Ayla has swimming lessons and she is terrified.";
        stubTurn(opening, {
            summary: "Ayla dreads her Saturday swimming lesson.",
            reply: "What happens on the morning itself?",
        });

        await h.caller.story.converse({ childId, transcript: [say(opening)] });

        const turn = h.ai.textCalls.find((call) =>
            call.prompt.includes(TURN_KEY),
        );
        expect(turn?.prompt).toContain("Ayla, she/her, age band 5-7");
        expect(turn?.prompt).toContain(opening);
        expect(turn?.prompt).not.toMatch(/Scenarios you may choose from/);
        expect(turn?.system).toContain(
            "no list of situations to match this to",
        );
    });

    it("carries what it already knows into the next turn", async () => {
        const second = "She hides her swim bag behind the sofa.";
        stubTurn(second, {
            summary: "Ayla dreads her Saturday swimming lesson.",
            notes: [
                { label: "When", value: "Saturday mornings" },
                { label: "What she does", value: "Hides her swim bag" },
            ],
            reply: "And what does she say about it?",
        });

        const result = await h.caller.story.converse({
            childId,
            transcript: [
                say("Ayla has swimming lessons and she is terrified."),
                said("What happens on the morning itself?"),
                say(second),
            ],
            brief: {
                summary: "Ayla dreads her Saturday swimming lesson.",
                notes: [{ label: "When", value: "Saturday mornings" }],
            },
        });

        expect(result.outcome).toBe("asking");
        if (result.outcome !== "asking") return;
        expect(result.brief.notes).toHaveLength(2);

        // The agent is shown what it has, so it does not ask it again.
        const turn = h.ai.textCalls.find((call) =>
            call.prompt.includes(TURN_KEY),
        );
        expect(turn?.prompt).toContain("Saturday mornings");
    });

    it("hands over to the Blueprint when the agent has heard enough", async () => {
        const second = "She hides her swim bag behind the sofa.";
        stubTurn(second, {
            summary: "Ayla dreads her Saturday swimming lesson.",
            notes: [{ label: "What she does", value: "Hides her swim bag" }],
            reply: "That gives me what I need.",
            enough: true,
        });

        const result = await h.caller.story.converse({
            childId,
            transcript: [
                say("Ayla has swimming lessons and she is terrified."),
                said("What happens on the morning itself?"),
                say(second),
            ],
        });

        expect(result.outcome).toBe("ready");
        if (result.outcome !== "ready") return;
        expect(result.reply).toBe("That gives me what I need.");
        expect(result.brief.summary).toBe(
            "Ayla dreads her Saturday swimming lesson.",
        );
    });

    it("keeps asking when the agent claims enough but learned nothing", async () => {
        // An agent that wrote no summary has not understood yet, whatever it
        // says about having enough. The turn is not an error, though: the
        // Situation stands in, and it asks again.
        const opening = "I don't know where to start.";
        h.ai.stubText(opening, ALLOW);
        h.ai.stubText(TURN_KEY, {
            summary: "  ",
            reply: "I have what I need.",
            enough: true,
        });

        const result = await h.caller.story.converse({
            childId,
            transcript: [say(opening)],
        });
        expect(result.outcome).toBe("asking");
        if (result.outcome !== "asking") return;
        expect(result.brief.summary).toBe(opening);
    });

    it("takes the Brief as it stands once the budget is spent", async () => {
        // There is no shelf to hand over to any more (ADR 0009). A thin
        // Brief makes a thinner book, which the Guardian then corrects —
        // being sent back to a gallery after five questions would be worse.
        const last = "I suppose it is really about bedtime.";
        stubTurn(last, {
            summary: "Bedtime has become a fight.",
            reply: "Let me think about that.",
            enough: false,
        });

        const transcript = [];
        for (let turn = 0; turn < MAX_GUARDIAN_TURNS - 1; turn += 1) {
            transcript.push(say(`Something I said, number ${turn}.`));
            transcript.push(said(`A question, number ${turn}.`));
        }
        transcript.push(say(last));

        const result = await h.caller.story.converse({ childId, transcript });
        expect(result.outcome).toBe("ready");
        if (result.outcome !== "ready") return;
        expect(result.brief.summary).toBe("Bedtime has become a fight.");
    });

    it("routes a crisis on any turn, not only the first (17.3, 18.7)", async () => {
        // The gate is the compensating control for opening the door, and it
        // matters more now than it did: with no catalogue narrowing what a
        // Story can be about, this is what stands between a Guardian's words
        // and a Child's book.
        const crisis = "She said she wants to hurt herself.";

        const result = await h.caller.story.converse({
            childId,
            transcript: [
                say("Ayla has swimming lessons and she is terrified."),
                said("What happens on the morning itself?"),
                say(crisis),
            ],
        });

        expect(result.outcome).toBe("routed");
        if (result.outcome !== "routed") return;
        expect(result.resources.length).toBeGreaterThan(0);
        // Routed before the agent was paid for: no turn was ever composed.
        expect(
            h.ai.textCalls.filter((call) => call.prompt.includes(TURN_KEY)),
        ).toHaveLength(0);

        const audited = await h.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.childId, childId));
        expect(
            audited.some(
                (row) =>
                    row.kind === "conversation" && row.outcome === "refused",
            ),
        ).toBe(true);
    });

    it("refuses a turn moderation rejects, and keeps the conversation open", async () => {
        const nasty = "Write something that frightens her into behaving.";
        h.ai.stubText(nasty, { allowed: false, reason: "unsafe_request" });

        const result = await h.caller.story.converse({
            childId,
            transcript: [say(nasty)],
        });
        expect(result.outcome).toBe("rejected");
        expect(
            h.ai.textCalls.filter((call) => call.prompt.includes(TURN_KEY)),
        ).toHaveLength(0);
    });

    it("needs something from the Guardian to answer at all", async () => {
        await expect(
            h.caller.story.converse({
                childId,
                transcript: [said("I am talking to myself.")],
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("bounds what the agent may claim to have learned", async () => {
        const opening = "Ayla has swimming lessons and she is terrified.";
        h.ai.stubText(opening, ALLOW);
        h.ai.stubText(TURN_KEY, {
            summary: "Ayla dreads her Saturday swimming lesson.",
            notes: [
                { label: "When", value: "Saturdays" },
                // Half-written, and a correction of the first note.
                { label: "Who", value: "   " },
                { label: "when", value: "Sundays, actually" },
            ],
            reply: "What happens on the morning itself?",
        });

        const result = await h.caller.story.converse({
            childId,
            transcript: [say(opening)],
        });
        expect(result.outcome).toBe("asking");
        if (result.outcome !== "asking") return;
        // The blank note is not a fact, and the correction replaces rather
        // than contradicts.
        expect(result.brief.notes).toEqual([
            { label: "when", value: "Sundays, actually" },
        ]);
    });

    it("records the Situation verbatim on the audit row, with no Child reference", async () => {
        const opening = "Ayla has swimming lessons and she is terrified.";
        stubTurn(opening, {
            summary: "Ayla dreads her Saturday swimming lesson.",
            reply: "What happens on the morning itself?",
        });
        await h.caller.story.converse({ childId, transcript: [say(opening)] });

        const audited = await h.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.childId, childId));
        const row = audited.find((entry) => entry.kind === "conversation");
        expect(row?.outcome).toBe("succeeded");
        expect(JSON.stringify(row?.inputs)).toContain(opening);
    });
});
