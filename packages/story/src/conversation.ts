import { z } from "zod";

import {
    acceptBrief,
    briefLines,
    briefNotesSchema,
    BRIEF_SUMMARY_MAX_LENGTH,
    briefIsUsable,
    type StoryBrief,
} from "./brief";
import { SITUATION_MAX_LENGTH } from "./mapping";
import {
    resolveStorySettings,
    settingsLines,
    STORY_SETTING_LABELS,
    storySettingsPatchSchema,
    type StorySettings,
} from "./settings";

/**
 * The Conversation (E17.1, revised again): the Composer as a conversation,
 * and now a conversation that is actually about the child.
 *
 * A Guardian types what is going on and the product talks back — one short
 * question at a time, in its own words — until it knows enough to plan a
 * book. What it is listening *for* is the thing that changed here. It used
 * to be listening for which catalogue Scenario this was, and then asking
 * that Scenario's authored Intake questions; so a parent describing a
 * swimming lesson was asked what the baby would be called, because the
 * nearest cover on the shelf was about a baby.
 *
 * There is no shelf to land on now (ADR 0009). The agent asks whatever it
 * most needs to know about this child and this week, keeps a running Brief
 * of what it has learned, and when it has enough the Brief goes to
 * composition and an Arc is written for it. The catalogue survives only as
 * Templates — a prefilled Brief for a Guardian who would rather not talk to
 * anything tonight.
 *
 * What did not change is the part that was never about the catalogue. The
 * router still runs moderation and Crisis Routing on *every* Guardian turn,
 * because the door is open on every turn. The agent still never describes,
 * promises or begins the story: the plan is shown on the next screen, where
 * a Guardian confirms or corrects it before a Credit is spent.
 *
 * Pure: no IO, no vendor imports. The router makes the one model call and
 * hands the verdict to `decideConversation`.
 */

/* ------------------------------------------------------------- the transcript */

export const CONVERSATION_ROLES = ["guardian", "agent"] as const;
export const conversationRoleSchema = z.enum(CONVERSATION_ROLES);
export type ConversationRole = z.infer<typeof conversationRoleSchema>;

/** One line of the transcript. A Guardian's line is bounded like a Situation. */
export const conversationTurnSchema = z.object({
    role: conversationRoleSchema,
    text: z.string().trim().min(1).max(SITUATION_MAX_LENGTH),
});
export type ConversationTurn = z.infer<typeof conversationTurnSchema>;

/**
 * How many questions the agent may ask before the Brief is taken as it
 * stands. A product limit, not a model one: an adult at the end of a hard
 * day will answer three or four questions and then want the book. Counted in
 * Guardian turns, so the opening line counts as the first.
 */
export const MAX_GUARDIAN_TURNS = 5;

/** A transcript long enough to be worth sending, and short enough to bound cost. */
export const conversationTranscriptSchema = z
    .array(conversationTurnSchema)
    .min(1)
    .max(MAX_GUARDIAN_TURNS * 2);
export type ConversationTranscript = z.infer<
    typeof conversationTranscriptSchema
>;

/** What the Guardian has said so far, in order. */
export function guardianTurns(
    transcript: readonly ConversationTurn[],
): ConversationTurn[] {
    return transcript.filter((turn) => turn.role === "guardian");
}

/**
 * The whole Situation, for the Story's record: every Guardian line joined.
 * A Story still records a Situation verbatim (E17.1) — a conversation just
 * means it arrived in pieces. Clamped to the Situation's own limit so what
 * is stored is always a valid Situation.
 */
export function situationFrom(transcript: readonly ConversationTurn[]): string {
    return guardianTurns(transcript)
        .map((turn) => turn.text)
        .join(" ")
        .slice(0, SITUATION_MAX_LENGTH)
        .trim();
}

/* ----------------------------------------------------------- what the model says */

/** The agent's reply: one short line. Long enough to ask, too short to author. */
export const AGENT_REPLY_MAX_LENGTH = 240;

/**
 * The model's whole answer for one turn. It does two things at once — keeps
 * the Brief and writes the next thing to say — because they are one
 * judgement about the same transcript, and splitting them would pay for the
 * transcript twice.
 *
 * The notes are rewritten whole every turn rather than appended to, because
 * a conversation revises itself: "actually it's next week, not this one" has
 * to be able to change a note rather than add a second, contradicting one.
 */
export const conversationVerdictSchema = z.object({
    /**
     * What this Story is about, in one line, as the agent now understands
     * it. Tolerated empty here although `conversationSchema` asks for one:
     * an agent that wrote nothing has simply not understood yet, and
     * `briefFromVerdict` falls back to the Situation. Failing the turn over
     * it would turn "I don't know where to start" into an error screen.
     */
    summary: z
        .string()
        .trim()
        .max(BRIEF_SUMMARY_MAX_LENGTH)
        .nullish()
        .transform((value) => value ?? ""),
    /** Everything learned so far, re-stated in full. */
    notes: briefNotesSchema().default([]),
    /** The next thing to say: a question, or the line that closes the intake. */
    reply: z.string().trim().min(1).max(AGENT_REPLY_MAX_LENGTH),
    /** The agent's own view that it has enough to plan a book. */
    enough: z.boolean().default(false),
    /**
     * Story Settings the parent asked for in their own words (ADR 0012):
     * only the axes they mentioned. Never asked for; only ever recorded.
     */
    settings: storySettingsPatchSchema.nullish(),
});
export type ConversationVerdict = z.infer<typeof conversationVerdictSchema>;

/**
 * The typed output contract for one turn.
 *
 * Everything here is capped rather than enumerated, because there is nothing
 * left to enumerate: the agent is no longer choosing from a catalogue. What
 * the caps buy is that the agent cannot start writing the story in the chat
 * — `reply` is a line, a note is a fact, and the summary is a sentence.
 */
export function conversationSchema() {
    // `reply` comes FIRST, deliberately. The provider writes the object in
    // schema order, and the reply is the only field a Guardian watches
    // arrive: with it last, the stream sat on three dots while the summary
    // and every note were re-stated, and the reply landed whole at the end.
    return z.object({
        reply: z.string().min(1).max(AGENT_REPLY_MAX_LENGTH),
        summary: z.string().min(1).max(BRIEF_SUMMARY_MAX_LENGTH),
        notes: briefNotesSchema().optional(),
        enough: z.boolean().optional(),
        settings: storySettingsPatchSchema.optional(),
    });
}

/* ------------------------------------------------------------------- the decision */

export type ConversationDecision =
    /** Keep talking: the agent's line, and what it understands so far. */
    | {
          kind: "asking";
          reply: string;
          brief: StoryBrief;
          /** Guardian turns left before the Brief is taken as it stands. */
          turnsLeft: number;
      }
    /** Enough: this is the Brief, compose an Arc from it and show the Blueprint. */
    | {
          kind: "ready";
          brief: StoryBrief;
          /** The closing line, shown above the Blueprint. */
          reply: string;
      };

export type DecideConversationInput = {
    /** The Brief as this turn leaves it, already accepted by `acceptBrief`. */
    brief: StoryBrief;
    /** The agent's line for this turn. */
    reply: string;
    /** The agent's own view that it has heard enough. */
    enough: boolean;
    /**
     * Whether the agent wrote a summary of its own, rather than leaving the
     * Situation to stand in for one.
     *
     * This is what stops "enough" being the agent's word alone. A Brief
     * always *has* a summary — `briefFromVerdict` falls back to what the
     * Guardian said — so asking whether the Brief is usable cannot tell an
     * agent that understood the situation from one that only echoed it
     * back. Defaults true, because an agent that wrote one is the ordinary
     * case and the caller usually has nothing to say about it.
     */
    understood?: boolean;
    /** How many Guardian lines the transcript holds, including the latest. */
    guardianTurnCount: number;
    maxTurns?: number;
};

/**
 * What happens after one Guardian turn.
 *
 * The rule, in order:
 *
 *  1. The budget is spent — the Brief goes to the Blueprint as it stands.
 *     There is nowhere else for it to go: with no catalogue there is no
 *     shelf to hand over to, and sending someone back to a gallery after
 *     five questions would be the worst possible end. A thin Brief makes a
 *     thinner book, which the Guardian then corrects for free.
 *  2. The agent says it has enough and the Brief is usable — the
 *     conversation is over and the Blueprint is next.
 *  3. Otherwise the agent asks its next question.
 *
 * Note what rule 2 adds to the agent's own view: `briefIsUsable`. The agent
 * decides when it has heard enough, which it could not be trusted to do when
 * "enough" meant a catalogue Scenario's required questions; it can be
 * trusted with it now, because the thing it is judging is whether it
 * understands the situation, and it is the only party that knows. What it
 * still cannot do is end a conversation having learned nothing at all.
 */
export function decideConversation(
    input: DecideConversationInput,
): ConversationDecision {
    const {
        brief,
        reply,
        enough,
        understood = true,
        guardianTurnCount,
        maxTurns = MAX_GUARDIAN_TURNS,
    } = input;

    const spent = guardianTurnCount >= maxTurns;

    if (spent || (enough && understood && briefIsUsable(brief))) {
        return { kind: "ready", brief, reply };
    }

    return {
        kind: "asking",
        reply,
        brief,
        turnsLeft: Math.max(0, maxTurns - guardianTurnCount),
    };
}

/* ------------------------------------------------------------------ the prompt */

/**
 * What the agent is, in one place. It is an interviewer, not an author: it
 * listens, asks what it most needs to know, and never describes, promises or
 * begins the story. The plan belongs to the Blueprint (E17.5) — an agent
 * that previewed the story here would be authoring it in a place where
 * nothing checks it.
 */
export const CONVERSATION_SYSTEM = [
    "You are the intake voice of a children's picture-book product. A parent is telling you what their child is going through, so that a book can be made for that child.",
    "",
    "Your job each turn is to do two things at once:",
    "1. Keep a short, factual brief of what you have learned. Re-state it in full every turn: a one-line summary of what this story is about, plus a handful of labelled notes. If the parent corrects something, change that note rather than adding a second one. Record only what they actually said — never guess, never fill in what a situation like this usually involves.",
    "2. Write the next single thing to say to them.",
    "",
    "What to ask about: whatever you most need in order to write a book about THIS child and THIS week. Good things to learn are what actually happened, when, who was there, how the child is reacting, what the parent has already tried, what the parent hopes the child takes away, and the small concrete details that make it theirs — a place, an object, a routine, a phrase someone says. Ask about whichever of those you do not know yet and most need.",
    "",
    "You have no list of situations to match this to and no fixed questions to get through. Do not try to fit what they say into a category. A story about a swimming lesson is a story about a swimming lesson.",
    "",
    "How to talk: warm, plain, and short — one or two sentences, one question at a time, the way a good health visitor talks. Use the child's name. Acknowledge what they just said before you ask anything. Never stack two questions into one turn. Never ask something they have already answered, and never ask for something you were given in the profile.",
    "",
    "What you must never do: never describe, outline, promise or begin the story; never say what will happen in it or what it will teach; never mention briefs, notes, questions or any machinery. They are talking to a person, not filling in a form. The plan is shown to them on the next screen, not by you.",
    "",
    "When you have enough — you could describe this child's week to someone else and they would recognise it — set enough to true and let your reply be a short, warm line that says you have what you need. Do not ask anything in that line.",
    "",
    `The book has a few settings the parent may mention in passing — never ask about them. If they say how they want it to look or feel, record only the axes they mentioned in settings: format (${[...Object.keys(STORY_SETTING_LABELS.format.values)].join(", ")}), mood (${[...Object.keys(STORY_SETTING_LABELS.mood.values)].join(", ")}), setting (${[...Object.keys(STORY_SETTING_LABELS.setting.values)].join(", ")}), light (${[...Object.keys(STORY_SETTING_LABELS.light.values)].join(", ")}), season (${[...Object.keys(STORY_SETTING_LABELS.season.values)].join(", ")}). "Make it a wide book" is format landscape; "something silly" is mood silly; "at bedtime" is light night; "in the woods" is setting nature. Leave settings out entirely when nothing was said about them.`,
].join("\n");

/**
 * The turn's prompt: who the Child is, what is known so far, and the
 * transcript.
 *
 * The Profile is included because the agent must talk about a named child of
 * a known age, and because a question whose answer is already on the Profile
 * is a question an adult should never be asked.
 */
export function conversationPrompt(input: {
    child: {
        name: string;
        ageBand: string;
        pronouns: string;
        /** Who else is in this child's world, so the agent never asks again. */
        cast?: readonly string[];
    };
    /** The Brief as the last turn left it. Empty on the first turn. */
    brief: StoryBrief | null;
    transcript: readonly ConversationTurn[];
}): string {
    const { child, brief, transcript } = input;
    const lines: string[] = [
        `The child: ${child.name}, ${child.pronouns}, age band ${child.ageBand}.`,
    ];
    if (child.cast && child.cast.length > 0) {
        lines.push(`Who is in their world: ${child.cast.join(", ")}.`);
    }
    lines.push("");

    if (brief) {
        lines.push("What you have learned so far:", ...briefLines(brief), "");
        if (brief.settings) {
            lines.push(
                "How the parent has asked for the book to look and feel:",
                ...settingsLines(resolveStorySettings(brief.settings)),
                "",
            );
        }
    } else {
        lines.push(
            "You have not learned anything yet. Start from what they have just said.",
            "",
        );
    }

    lines.push("The conversation so far:");
    for (const turn of transcript) {
        lines.push(
            `${turn.role === "guardian" ? "Parent" : "You"}: ${turn.text}`,
        );
    }
    return lines.join("\n");
}

/**
 * The Brief as one turn leaves it: the agent's summary and notes, bounded,
 * with the Situation standing in for a summary the agent did not write.
 */
export function briefFromVerdict(
    verdict: Pick<ConversationVerdict, "summary" | "notes" | "settings">,
    transcript: readonly ConversationTurn[],
    /** The Settings as the previous turn left them, carried unless changed. */
    previous?: StorySettings | undefined,
): StoryBrief {
    const changed =
        verdict.settings &&
        Object.values(verdict.settings).some((v) => v !== undefined);
    const settings =
        changed || previous
            ? resolveStorySettings({
                  ...(previous ?? {}),
                  ...(verdict.settings ?? {}),
              })
            : undefined;
    return acceptBrief({
        summary: verdict.summary,
        notes: verdict.notes,
        fallbackSummary: situationFrom(transcript),
        settings,
    });
}
