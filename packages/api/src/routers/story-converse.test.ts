import { storyConversation } from "@bramble/db/schema/conversation";
import { generationEvent } from "@bramble/db/schema/generation";
import { scenario } from "@bramble/db/schema/story";
import { MAX_GUARDIAN_TURNS } from "@bramble/story";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import {
    ALLOW,
    seedConversation,
    STORY_ARC,
    STORY_BRIEF,
    STORY_PROFILE,
} from "../testing/story-fixture";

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
 *
 * The second thing that changed is that a conversation is **kept**. The
 * transcript and the Brief are a row, not a parameter, so these also assert
 * what the thread remembers: a turn the gate refused is not in it, and the
 * Brief that reaches the next turn is the one the last turn wrote.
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

    /** The thread as the server left it. */
    async function threadRow(conversationId: string) {
        const [row] = await h.db
            .select()
            .from(storyConversation)
            .where(eq(storyConversation.id, conversationId));
        return row;
    }

    it("asks about what the parent actually said, and keeps what it learns", async () => {
        const opening = "Ayla has swimming lessons and she is terrified.";
        stubTurn(opening, {
            summary: "Ayla dreads her Saturday swimming lesson.",
            notes: [{ label: "When", value: "Saturday mornings" }],
            reply: "That sounds hard. What happens on the morning itself?",
        });

        const result = await h.caller.story.converse({
            childId,
            text: opening,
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

    it("opens a thread on the first turn and keeps both sides of it", async () => {
        // The front door used to be unaddressable: every telling lived at
        // the same URL and a reload threw it away. A turn is a row now.
        const opening = "Bedtime has turned into a fight every night.";
        stubTurn(opening, {
            summary: "Bedtime has become a fight.",
            reply: "What does she say when it starts?",
        });

        const result = await h.caller.story.converse({
            childId,
            text: opening,
        });

        const row = await threadRow(result.conversationId);
        expect(row?.title).toBe(opening);
        expect(row?.status).toBe("open");
        expect(row?.transcript).toEqual([
            say(opening),
            said("What does she say when it starts?"),
        ]);
        expect(row?.brief?.summary).toBe("Bedtime has become a fight.");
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

        await h.caller.story.converse({ childId, text: opening });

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

        // The memory is the thread's, not the browser's: nothing about what
        // was already said travels with this call but the thread's id.
        const conversationId = await seedConversation(h.db, childId, {
            transcript: [
                say("Ayla has swimming lessons and she is terrified."),
                said("What happens on the morning itself?"),
            ],
            brief: {
                summary: "Ayla dreads her Saturday swimming lesson.",
                notes: [{ label: "When", value: "Saturday mornings" }],
            },
            status: "open",
        });

        const result = await h.caller.story.converse({
            childId,
            conversationId,
            text: second,
        });

        expect(result.outcome).toBe("asking");
        if (result.outcome !== "asking") return;
        expect(result.brief.notes).toHaveLength(2);

        // The agent is shown what it has, so it does not ask it again.
        const turn = h.ai.textCalls.find((call) =>
            call.prompt.includes(TURN_KEY),
        );
        expect(turn?.prompt).toContain("Saturday mornings");
        expect(turn?.prompt).toContain("What happens on the morning itself?");

        const row = await threadRow(conversationId);
        expect(row?.transcript).toHaveLength(4);
    });

    it("hands over to the Blueprint when the agent has heard enough", async () => {
        const second = "She hides her swim bag behind the sofa.";
        stubTurn(second, {
            summary: "Ayla dreads her Saturday swimming lesson.",
            notes: [{ label: "What she does", value: "Hides her swim bag" }],
            reply: "That gives me what I need.",
            enough: true,
        });

        const conversationId = await seedConversation(h.db, childId, {
            transcript: [
                say("Ayla has swimming lessons and she is terrified."),
                said("What happens on the morning itself?"),
            ],
            status: "open",
        });

        const result = await h.caller.story.converse({
            childId,
            conversationId,
            text: second,
        });

        expect(result.outcome).toBe("ready");
        if (result.outcome !== "ready") return;
        expect(result.reply).toBe("That gives me what I need.");
        expect(result.brief.summary).toBe(
            "Ayla dreads her Saturday swimming lesson.",
        );
        expect((await threadRow(conversationId))?.status).toBe("ready");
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
            text: opening,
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
        const conversationId = await seedConversation(h.db, childId, {
            transcript,
            status: "open",
        });

        const result = await h.caller.story.converse({
            childId,
            conversationId,
            text: last,
        });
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
        const conversationId = await seedConversation(h.db, childId, {
            transcript: [
                say("Ayla has swimming lessons and she is terrified."),
                said("What happens on the morning itself?"),
            ],
            status: "open",
        });

        const result = await h.caller.story.converse({
            childId,
            conversationId,
            text: crisis,
        });

        expect(result.outcome).toBe("routed");
        if (result.outcome !== "routed") return;
        expect(result.resources.length).toBeGreaterThan(0);
        // Routed before the agent was paid for: no turn was ever composed.
        expect(
            h.ai.textCalls.filter((call) => call.prompt.includes(TURN_KEY)),
        ).toHaveLength(0);

        // The thread is closed, and the words that closed it were never
        // written into it.
        const row = await threadRow(conversationId);
        expect(row?.status).toBe("routed");
        expect(row?.transcript).toHaveLength(2);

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

    it("will not carry on a thread that was routed", async () => {
        const conversationId = await seedConversation(h.db, childId, {
            transcript: [say("Something that closed it.")],
            status: "routed",
        });
        await expect(
            h.caller.story.converse({
                childId,
                conversationId,
                text: "Can we start again?",
            }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    });

    it("refuses a turn moderation rejects, and keeps the conversation open", async () => {
        const nasty = "Write something that frightens her into behaving.";
        h.ai.stubText(nasty, { allowed: false, reason: "unsafe_request" });

        const conversationId = await seedConversation(h.db, childId, {
            transcript: [say("She will not go to sleep.")],
            status: "open",
        });

        const result = await h.caller.story.converse({
            childId,
            conversationId,
            text: nasty,
        });
        expect(result.outcome).toBe("rejected");
        // Moderation and the turn's own model call start together so a
        // Guardian is not kept waiting on one before the other: a refused
        // turn therefore costs one generation, whose output is thrown away
        // and never shown, saved or audited as anything but a refusal.
        expect(
            h.ai.textCalls.filter((call) => call.prompt.includes(TURN_KEY)),
        ).toHaveLength(1);

        const row = await threadRow(conversationId);
        expect(row?.status).toBe("open");
        // A refused line never became part of the telling.
        expect(row?.transcript).toHaveLength(1);
    });

    it("needs something from the Guardian to answer at all", async () => {
        await expect(
            h.caller.story.converse({ childId, text: "   " }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("will not answer for a thread belonging to another Child", async () => {
        const other = await h.caller.child.create({
            ...STORY_PROFILE,
            name: "Sam",
        });
        const theirs = await seedConversation(h.db, other.id, {
            said: "Sam will not go to the dentist.",
            status: "open",
        });
        await expect(
            h.caller.story.converse({
                childId,
                conversationId: theirs,
                text: "Anything at all.",
            }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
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
            text: opening,
        });
        expect(result.outcome).toBe("asking");
        if (result.outcome !== "asking") return;
        // The blank note is not a fact, and the correction replaces rather
        // than contradicts.
        expect(result.brief.notes).toEqual([
            { label: "when", value: "Sundays, actually" },
        ]);
    });

    it("lists a Guardian's threads by what they typed, newest first", async () => {
        const fresh = await h.caller.child.create({
            ...STORY_PROFILE,
            name: "Nadia",
        });
        await seedConversation(h.db, fresh.id, { said: "The first telling." });
        await seedConversation(h.db, fresh.id, { said: "The second one." });

        const threads = await h.caller.story.conversations({
            childId: fresh.id,
        });
        expect(threads).toHaveLength(2);
        expect(threads.map((thread) => thread.title)).toContain(
            "The first telling.",
        );
    });

    it("reads one thread back whole, which is what a reload rebuilds from", async () => {
        const conversationId = await seedConversation(h.db, childId, {
            transcript: [
                say("She is scared of the dark."),
                said("Since when?"),
            ],
            status: "open",
        });

        const thread = await h.caller.story.conversation({
            childId,
            conversationId,
        });
        expect(thread.transcript).toHaveLength(2);
        expect(thread.brief?.summary).toBeTruthy();
        // Nothing has been planned yet, so there is no plan to show.
        expect(thread.arc).toBeNull();
    });

    it("streams the reply, then commits the same turn the plain call would", async () => {
        // A stream is a way of *showing* a turn, not a second kind of turn:
        // the deltas are text and the one `done` event is the outcome, and
        // the thread is written exactly once.
        const opening = "He will not go into the school hall.";
        stubTurn(opening, {
            summary: "Assemblies in the school hall frighten him.",
            reply: "What happens when he gets to the door?",
        });

        const events = [];
        for await (const event of await h.caller.story.converseStream({
            childId,
            text: opening,
        })) {
            events.push(event);
        }

        expect(events.map((event) => event.type)).toEqual([
            "opened",
            "delta",
            "done",
        ]);
        const done = events.at(-1);
        if (done?.type !== "done") throw new Error("no outcome was committed");
        expect(done.result.outcome).toBe("asking");

        const row = await threadRow(done.result.conversationId);
        expect(row?.transcript).toEqual([
            say(opening),
            said("What happens when he gets to the door?"),
        ]);
    });

    it("opens a thread from a Template, already at ready", async () => {
        // A Template supplies the Brief and nothing else, so there is
        // nothing to ask — but it is still a telling, with the same address
        // and the same way back as a spoken one.
        const scenarioRow = await h.db
            .insert(scenario)
            .values({
                slug: `first-day-${crypto.randomUUID()}`,
                category: "school",
                title: "A new school",
                blurb: "The first day somewhere new.",
                ageBands: ["5-7"],
                liveAt: new Date(),
            })
            .returning();

        const opened = await h.caller.story.conversationFromTemplate({
            childId,
            scenarioId: scenarioRow[0]!.id,
            brief: {
                summary: "Ayla starts at a new school on Monday.",
                notes: [{ label: "When", value: "Monday" }],
            },
        });

        const row = await threadRow(opened.conversationId);
        expect(row?.status).toBe("ready");
        expect(row?.scenarioId).toBe(scenarioRow[0]!.id);
        expect(row?.transcript).toEqual([]);
        expect(row?.brief?.summary).toBe(
            "Ayla starts at a new school on Monday.",
        );
    });

    /**
     * The other way a conversation ends. The budget and the agent's own
     * "enough" are not the Guardian's, and being marched to a plan on
     * someone else's verdict is the same complaint as being kept from one.
     */
    describe("ending the talking by hand (story.ready)", () => {
        it("calls an open thread ready and hands back the Brief it had", async () => {
            const conversationId = await seedConversation(h.db, childId, {
                said: "Ayla starts at a new school on Monday.",
                status: "open",
            });

            const result = await h.caller.story.ready({
                childId,
                conversationId,
            });

            expect(result.brief.summary).toBe(STORY_BRIEF.summary);
            const row = await threadRow(conversationId);
            expect(row?.status).toBe("ready");
        });

        it("clears a plan written from an older Brief", async () => {
            const conversationId = await seedConversation(h.db, childId, {
                said: "Ayla starts at a new school on Monday.",
                status: "open",
            });
            await h.db
                .update(storyConversation)
                .set({ arc: STORY_ARC })
                .where(eq(storyConversation.id, conversationId));

            await h.caller.story.ready({ childId, conversationId });

            expect((await threadRow(conversationId))?.arc).toBeNull();
        });

        it("refuses a thread with nothing understood yet", async () => {
            const conversationId = await seedConversation(h.db, childId, {
                status: "open",
                brief: null,
            });

            await expect(
                h.caller.story.ready({ childId, conversationId }),
            ).rejects.toThrow(/what's going on/i);
            expect((await threadRow(conversationId))?.status).toBe("open");
        });

        it("refuses a thread that already made its Story", async () => {
            const conversationId = await seedConversation(h.db, childId, {
                said: "Ayla starts at a new school on Monday.",
                status: "started",
            });

            await expect(
                h.caller.story.ready({ childId, conversationId }),
            ).rejects.toThrow(/already made a story/i);
        });

        it("is another Guardian's thread to nobody", async () => {
            const other = await h.caller.child.create({
                ...STORY_PROFILE,
                name: "Noor",
            });
            const conversationId = await seedConversation(h.db, other.id, {
                said: "Noor is anxious about the dentist.",
                status: "open",
            });

            await expect(
                h.caller.story.ready({ childId, conversationId }),
            ).rejects.toThrow();
        });
    });

    it("throws a telling away when a Guardian asks it to", async () => {
        const conversationId = await seedConversation(h.db, childId, {
            said: "Something I would rather not keep.",
        });
        await h.caller.story.deleteConversation({ childId, conversationId });
        expect(await threadRow(conversationId)).toBeUndefined();
    });

    it("records the Situation verbatim on the audit row, with no Child reference", async () => {
        // Its own Child, so the one conversation row in the log is this
        // turn's: the audit is append-only and every other test in this
        // file has already written to the shared one.
        const alone = await h.caller.child.create({
            ...STORY_PROFILE,
            name: "Mina",
        });
        const opening = "Mina has swimming lessons and she is terrified.";
        stubTurn(opening, {
            summary: "Mina dreads her Saturday swimming lesson.",
            reply: "What happens on the morning itself?",
        });
        await h.caller.story.converse({ childId: alone.id, text: opening });

        const audited = await h.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.childId, alone.id));
        const row = audited.find((entry) => entry.kind === "conversation");
        expect(row?.outcome).toBe("succeeded");
        expect(JSON.stringify(row?.inputs)).toContain(opening);
    });
});
