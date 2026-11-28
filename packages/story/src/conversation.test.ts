import { describe, expect, it } from "vitest";

import type { StoryBrief } from "./brief";
import {
    briefFromVerdict,
    conversationPrompt,
    conversationSchema,
    conversationTranscriptSchema,
    CONVERSATION_SYSTEM,
    decideConversation,
    guardianTurns,
    MAX_GUARDIAN_TURNS,
    situationFrom,
    type ConversationTurn,
    type DecideConversationInput,
} from "./conversation";

/**
 * E17.1 under ADR 0009 — the Conversation is an open interview. There is no
 * catalogue to land on and no authored question set to get through, so what
 * is tested here is the budget, the Brief it accumulates, and the promise
 * that the agent never gets to write the story in the chat.
 */

const transcript: ConversationTurn[] = [
    {
        role: "guardian",
        text: "Maya has swimming lessons and she's terrified.",
    },
    { role: "agent", text: "That sounds hard. What happens on the morning?" },
    { role: "guardian", text: "She hides her swim bag behind the sofa." },
];

const brief: StoryBrief = {
    summary: "Maya dreads her Saturday swimming lesson.",
    notes: [{ label: "What she does", value: "Hides her swim bag" }],
};

const decide = (overrides: Partial<DecideConversationInput> = {}) =>
    decideConversation({
        brief,
        reply: "And what does she say about it?",
        enough: false,
        guardianTurnCount: 2,
        ...overrides,
    });

describe("the transcript", () => {
    it("keeps only the Guardian's lines, in order", () => {
        expect(guardianTurns(transcript).map((turn) => turn.text)).toEqual([
            "Maya has swimming lessons and she's terrified.",
            "She hides her swim bag behind the sofa.",
        ]);
    });

    it("joins them into the Situation a Story records", () => {
        expect(situationFrom(transcript)).toBe(
            "Maya has swimming lessons and she's terrified. She hides her swim bag behind the sofa.",
        );
    });

    it("bounds the transcript so one conversation cannot grow without limit", () => {
        const long = Array.from({ length: MAX_GUARDIAN_TURNS * 2 + 1 }, () => ({
            role: "guardian" as const,
            text: "more",
        }));
        expect(conversationTranscriptSchema.safeParse(long).success).toBe(
            false,
        );
        expect(conversationTranscriptSchema.safeParse([]).success).toBe(false);
    });
});

describe("decideConversation", () => {
    it("keeps asking while the agent has not heard enough", () => {
        const decision = decide();
        expect(decision.kind).toBe("asking");
        if (decision.kind !== "asking") return;
        expect(decision.reply).toBe("And what does she say about it?");
        expect(decision.brief).toEqual(brief);
        expect(decision.turnsLeft).toBe(MAX_GUARDIAN_TURNS - 2);
    });

    it("is ready when the agent says so and the Brief is usable", () => {
        const decision = decide({ enough: true });
        expect(decision.kind).toBe("ready");
        if (decision.kind !== "ready") return;
        expect(decision.brief).toEqual(brief);
    });

    it("keeps asking when the agent claims enough but learned nothing", () => {
        expect(
            decide({ enough: true, brief: { summary: "", notes: [] } }).kind,
        ).toBe("asking");
    });

    it("keeps asking when the agent only echoed the Guardian back", () => {
        // A Brief always has a summary — the Situation stands in when the
        // agent wrote none — so "is it usable" cannot tell understanding
        // from an echo. `understood` is what can.
        expect(decide({ enough: true, understood: false }).kind).toBe("asking");
    });

    it("takes the Brief as it stands once the budget is spent", () => {
        // There is no shelf to fall back to any more (ADR 0009): a thin
        // Brief makes a thinner book, which the Guardian then corrects.
        const decision = decide({
            enough: false,
            guardianTurnCount: MAX_GUARDIAN_TURNS,
        });
        expect(decision.kind).toBe("ready");
    });

    it("never reports negative turns left", () => {
        const decision = decide({ guardianTurnCount: 99, maxTurns: 100 });
        expect(decision.kind).toBe("asking");
        if (decision.kind !== "asking") return;
        expect(decision.turnsLeft).toBe(1);
    });
});

describe("the model's contract", () => {
    it("caps the reply so the agent cannot write the story in the chat", () => {
        const schema = conversationSchema();
        expect(
            schema.safeParse({
                summary: "Maya dreads swimming.",
                reply: "x".repeat(2000),
            }).success,
        ).toBe(false);
    });

    it("needs a summary: an agent that understood nothing reports nothing", () => {
        expect(
            conversationSchema().safeParse({ reply: "Tell me more." }).success,
        ).toBe(false);
    });

    it("accepts a turn with no notes yet", () => {
        expect(
            conversationSchema().safeParse({
                summary: "Maya dreads swimming.",
                reply: "What happens on the morning?",
            }).success,
        ).toBe(true);
    });
});

describe("briefFromVerdict", () => {
    it("keeps what the agent reported", () => {
        expect(
            briefFromVerdict(
                {
                    summary: "Maya dreads swimming.",
                    notes: [{ label: "When", value: "Saturdays" }],
                },
                transcript,
            ),
        ).toEqual({
            summary: "Maya dreads swimming.",
            notes: [{ label: "When", value: "Saturdays" }],
        });
    });

    it("falls back to the Situation when the agent wrote no summary", () => {
        expect(
            briefFromVerdict({ summary: "", notes: [] }, transcript).summary,
        ).toBe(situationFrom(transcript));
    });
});

describe("the prompt", () => {
    it("tells the agent who the child is and what it already knows", () => {
        const prompt = conversationPrompt({
            child: {
                name: "Maya",
                ageBand: "5-7",
                pronouns: "she/her",
                cast: ["Baba", "Pip (dog)"],
            },
            brief,
            transcript,
        });

        expect(prompt).toContain("Maya, she/her, age band 5-7");
        expect(prompt).toContain("Pip (dog)");
        expect(prompt).toContain("Maya dreads her Saturday swimming lesson.");
        expect(prompt).toContain("Hides her swim bag");
        expect(prompt).toContain(
            "Parent: She hides her swim bag behind the sofa.",
        );
    });

    it("says plainly that there is nothing known yet on the first turn", () => {
        const prompt = conversationPrompt({
            child: { name: "Maya", ageBand: "5-7", pronouns: "she/her" },
            brief: null,
            transcript: [transcript[0]!],
        });
        expect(prompt).toContain("have not learned anything yet");
    });

    it("forbids the agent describing or beginning the story", () => {
        expect(CONVERSATION_SYSTEM).toContain("never describe");
        expect(CONVERSATION_SYSTEM).toContain("one question at a time");
        // And forbids the thing that made the old conversation feel like a
        // form: fitting what a parent says into a category.
        expect(CONVERSATION_SYSTEM).toContain(
            "no list of situations to match this to",
        );
    });
});
