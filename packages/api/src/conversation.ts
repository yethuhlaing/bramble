import type { Ai } from "@bramble/ai";
import type { Database } from "@bramble/db";
import {
    storyConversation,
    type ConversationStatus,
    type ConversationTurn,
} from "@bramble/db/schema/conversation";
import type {
    StoryBrief,
    StoryForm,
    StoryStoryline,
} from "@bramble/db/schema/story";
import {
    briefFromVerdict,
    conversationPrompt,
    conversationSchema,
    conversationVerdictSchema,
    CONVERSATION_SYSTEM,
    castFromProfile,
    decideConversation,
    detectCrisis,
    guardianTurns,
    situationFrom,
    type EngineProfile,
    type ResourceLink,
} from "@bramble/story";
import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";

import { recordGenerationEvent } from "./generation-events";
import { preGenerationGate } from "./safety";

/**
 * The Conversation, kept (ADR 0009, revised).
 *
 * It used to be stateless: the browser held the transcript and the Brief and
 * handed both back on every turn. That was cheap and it was wrong twice
 * over. A Guardian could not return to what they had already said — every
 * telling lived at the same `/stories/new` and a reload threw it away — and
 * the gate was shown a transcript the client could have written itself.
 *
 * A thread is a row now. This module owns it: opening one, appending to it,
 * and the turn itself. The turn reads the transcript and the Brief **from
 * the thread**, never from the caller, which is what makes the Brief a
 * memory of this telling rather than a parameter of this request.
 */

export type ConversationRow = typeof storyConversation.$inferSelect;

/** The Guardian's opening line is what a thread is called in a list. */
const TITLE_MAX = 90;
function titleFrom(text: string): string {
    const trimmed = text.trim().replace(/\s+/g, " ");
    return trimmed.length <= TITLE_MAX
        ? trimmed
        : `${trimmed.slice(0, TITLE_MAX - 1).trimEnd()}…`;
}

/**
 * One thread of this Child's. Scoped by `childId` as well as by id: the
 * Guardianship check upstream authorises the Child, so a thread id from
 * another Child must not resolve here.
 */
export async function threadOrThrow(
    db: Database,
    childId: string,
    conversationId: string,
): Promise<ConversationRow> {
    const [row] = await db
        .select()
        .from(storyConversation)
        .where(
            and(
                eq(storyConversation.id, conversationId),
                eq(storyConversation.childId, childId),
            ),
        )
        .limit(1);
    if (!row) {
        throw new TRPCError({
            code: "NOT_FOUND",
            message: "That conversation is not here any more",
        });
    }
    return row;
}

/**
 * Every thread of this Child's, most recently touched first; or only those
 * of one Form, for a caller that wants one. The Home's desk lists them all.
 */
export async function listThreads(
    db: Database,
    childId: string,
    form?: StoryForm,
): Promise<ConversationRow[]> {
    return db
        .select()
        .from(storyConversation)
        .where(
            and(
                eq(storyConversation.childId, childId),
                form ? eq(storyConversation.form, form) : undefined,
            ),
        )
        .orderBy(desc(storyConversation.updatedAt));
}

export async function openThread(
    db: Database,
    childId: string,
    values: {
        title?: string | null;
        brief?: StoryBrief | null;
        scenarioId?: string | null;
        status?: ConversationStatus;
        transcript?: ConversationTurn[];
        /**
         * The Form it is becoming. `book` from birth (the column default);
         * a thread becomes `film` only at the fork on the Blueprint.
         */
        form?: StoryForm;
    } = {},
): Promise<ConversationRow> {
    const [row] = await db
        .insert(storyConversation)
        .values({
            childId,
            title: values.title ?? null,
            brief: values.brief ?? null,
            scenarioId: values.scenarioId ?? null,
            status: values.status ?? "open",
            transcript: values.transcript ?? [],
            form: values.form ?? "book",
        })
        .returning();
    if (!row) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    }
    return row;
}

export async function saveThread(
    db: Database,
    conversationId: string,
    patch: Partial<{
        title: string | null;
        status: ConversationStatus;
        transcript: ConversationTurn[];
        brief: StoryBrief | null;
        arc: unknown;
        /** The Storyline and its lock (SM3); edited in place by SM5. */
        storyline: StoryStoryline | null;
        scenarioId: string | null;
        storyId: string | null;
        /** The Form chosen on the Blueprint; `film` for good at the fork. */
        form: StoryForm;
        /** A Film's choices (ADR 0013): see the columns. */
        voice: string | null;
        ambience: boolean | null;
        settingsConfirmed: boolean;
    }>,
): Promise<void> {
    await db
        .update(storyConversation)
        .set(patch)
        .where(eq(storyConversation.id, conversationId));
}

/* ------------------------------------------------------------------ a turn */

export type ConverseOutcome =
    | {
          outcome: "asking";
          conversationId: string;
          reply: string;
          brief: StoryBrief;
          turnsLeft: number;
      }
    | {
          outcome: "ready";
          conversationId: string;
          reply: string;
          brief: StoryBrief;
      }
    | {
          outcome: "routed";
          conversationId: string;
          resources: readonly ResourceLink[];
      }
    | { outcome: "rejected"; conversationId: string };

/**
 * What a streamed turn emits. The deltas are the agent's reply as it is
 * written — text only, and never anything to act on. The single `done`
 * carries the committed outcome, after the thread has been written.
 */
export type ConverseEvent =
    | { type: "opened"; conversationId: string }
    | { type: "delta"; reply: string }
    | { type: "done"; result: ConverseOutcome };

export type ConverseDeps = {
    db: Database;
    ai: Ai;
    requestId: string;
};

export type ConverseInput = {
    childId: string;
    /** The thread to continue. Absent opens a new one. */
    conversationId?: string | null;
    /** What the Guardian just said. */
    text: string;
    profile: EngineProfile & { name: string };
    /** Whether the reply is streamed. A drained stream is the same turn. */
    stream?: boolean;
};

/**
 * One Guardian turn, start to finish.
 *
 * The order is the whole point and has not changed: the gate runs on *this
 * turn's words* before they reach an agent or are stored anywhere (17.3,
 * 18.7), and a refused turn is never appended — it did not become part of
 * the telling. What changed is where the telling lives.
 */
export async function* converseTurn(
    deps: ConverseDeps,
    input: ConverseInput,
): AsyncGenerator<ConverseEvent> {
    const { db, ai, requestId } = deps;
    const text = input.text.trim();
    if (text.length === 0) {
        throw new TRPCError({
            code: "BAD_REQUEST",
            message: "The conversation has nothing from the Guardian in it",
        });
    }

    const thread = input.conversationId
        ? await threadOrThrow(db, input.childId, input.conversationId)
        : await openThread(db, input.childId, { title: titleFrom(text) });
    if (!input.conversationId) {
        yield { type: "opened", conversationId: thread.id };
    }

    if (thread.status === "routed") {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "This conversation was closed. Start a new one.",
        });
    }
    // Closed by the Story it made: a Book thread at `story.start`, a Film
    // thread at `film.generate`. A Film thread carries its draft Story from
    // the fork on (ADR 0013), so the Story's existence alone does not close
    // it; the status does.
    if (thread.status === "started") {
        throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
                "This conversation already made a story. Start a new one to tell it again.",
        });
    }

    const history = thread.transcript;
    const pending: ConversationTurn[] = [
        ...history,
        { role: "guardian", text },
    ];
    const said = guardianTurns(pending);

    const audit = (outcome: "succeeded" | "refused", outputs: unknown) =>
        recordGenerationEvent(db, {
            requestId,
            childId: input.childId,
            kind: "conversation",
            inputs: {
                conversationId: thread.id,
                turn: said.length,
                latest: text,
                situation: situationFrom(pending),
            },
            outputs,
            outcome,
        });

    // Crisis Routing and moderation, on this turn's words, before the turn
    // is stored anywhere. The gate and the model call start together — the
    // moderation call and the reply's first words used to run one after
    // the other, and that was most of the wait — but nothing is shown and
    // nothing is saved until the gate has answered. A refused turn aborts
    // the generation and throws away whatever it had written.
    // Crisis Routing first and alone: it is a pure check on the words, it
    // costs nothing, and a turn it catches must never reach a model.
    const crisis = detectCrisis(text);
    if (crisis.crisis) {
        await audit("refused", { reason: "crisis" });
        await saveThread(db, thread.id, { status: "routed" });
        const result: ConverseOutcome = {
            outcome: "routed",
            conversationId: thread.id,
            resources: crisis.resources,
        };
        yield { type: "done", result };
        return;
    }

    const gate = preGenerationGate(
        ai,
        {
            intakeText: text,
            scenario: { sensitive: false },
            improvised: false,
        },
        { requestId },
    );
    // Lost gate verdicts must not become unhandled rejections while the
    // generation below is being awaited; they are re-awaited right after.
    gate.catch(() => {});

    const refuse = async (
        verdict: Awaited<typeof gate> & { ok: false },
    ): Promise<ConverseOutcome> => {
        await audit("refused", { reason: verdict.reason });
        if (verdict.reason === "crisis") {
            // A routed thread is closed: nothing may be made from it, and
            // the row says so rather than the browser remembering it did.
            await saveThread(db, thread.id, { status: "routed" });
            return {
                outcome: "routed",
                conversationId: thread.id,
                resources: verdict.resources,
            };
        }
        return { outcome: "rejected", conversationId: thread.id };
    };

    const prompt = conversationPrompt({
        child: {
            name: input.profile.name,
            ageBand: input.profile.ageBand,
            pronouns: input.profile.pronouns,
            cast: castFromProfile(input.profile),
        },
        brief: thread.brief ?? null,
        transcript: pending,
    });

    const abort = new AbortController();
    let raw: unknown;
    if (input.stream) {
        let shown = "";
        let cleared = false;
        try {
            for await (const event of ai.text.stream(
                {
                    role: "text.bulk",
                    schema: conversationSchema(),
                    system: CONVERSATION_SYSTEM,
                    prompt,
                },
                { requestId, signal: abort.signal },
            )) {
                if (event.type === "final") {
                    raw = event.value;
                    break;
                }
                // Only the reply is shown as it arrives. The summary, the
                // notes and `enough` are decisions, and a half-built
                // decision is not one — they are read once, from the
                // validated final value.
                const partial = event.value as { reply?: unknown };
                if (
                    typeof partial.reply !== "string" ||
                    partial.reply === shown
                ) {
                    continue;
                }
                // The first phrase waits for the gate; after that it has
                // answered and the wait is free.
                if (!cleared) {
                    const verdict = await gate;
                    if (!verdict.ok) {
                        abort.abort();
                        yield { type: "done", result: await refuse(verdict) };
                        return;
                    }
                    cleared = true;
                }
                shown = partial.reply;
                yield { type: "delta", reply: shown };
            }
        } catch (error) {
            // A generation this turn aborted itself is not a failure.
            if (!abort.signal.aborted) throw error;
        }
    } else {
        const generated = ai.text.generate(
            {
                role: "text.bulk",
                schema: conversationSchema(),
                system: CONVERSATION_SYSTEM,
                prompt,
            },
            { requestId, signal: abort.signal },
        );
        generated.catch(() => {});
        const verdict = await gate;
        if (!verdict.ok) {
            abort.abort();
            yield { type: "done", result: await refuse(verdict) };
            return;
        }
        raw = (await generated).value;
    }

    // A reply short enough to arrive in one piece never passed the check
    // above; a refused one that did is still refused.
    {
        const verdict = await gate;
        if (!verdict.ok) {
            yield { type: "done", result: await refuse(verdict) };
            return;
        }
    }

    const verdict = conversationVerdictSchema.parse(raw);
    const brief = briefFromVerdict(
        verdict,
        pending,
        thread.brief?.settings ?? undefined,
    );

    const decision = decideConversation({
        brief,
        reply: verdict.reply,
        enough: verdict.enough,
        // An agent that wrote no summary of its own has not understood yet,
        // whatever it says about having enough: the Brief's summary is then
        // only the Guardian's words echoed back, which is not a thing to
        // plan a book from.
        understood: verdict.summary.trim().length > 0,
        guardianTurnCount: said.length,
    });

    const transcript: ConversationTurn[] = [
        ...pending,
        { role: "agent", text: decision.reply },
    ];
    await saveThread(db, thread.id, {
        transcript,
        brief: decision.brief,
        status: decision.kind === "ready" ? "ready" : "open",
        title: thread.title ?? titleFrom(text),
        // Reaching "ready" again is a new telling, so the plan written from
        // the old Brief is no longer the plan for this one.
        ...(decision.kind === "ready" ? { arc: null } : {}),
    });

    await audit("succeeded", {
        kind: decision.kind,
        turn: said.length,
        summary: brief.summary,
        notes: brief.notes.length,
    });

    const result: ConverseOutcome =
        decision.kind === "ready"
            ? {
                  outcome: "ready",
                  conversationId: thread.id,
                  reply: decision.reply,
                  brief: decision.brief,
              }
            : {
                  outcome: "asking",
                  conversationId: thread.id,
                  reply: decision.reply,
                  brief: decision.brief,
                  turnsLeft: decision.turnsLeft,
              };
    yield { type: "done", result };
}

/** The same turn, drained: for callers that want only the outcome. */
export async function converseOnce(
    deps: ConverseDeps,
    input: ConverseInput,
): Promise<ConverseOutcome> {
    for await (const event of converseTurn(deps, input)) {
        if (event.type === "done") return event.result;
    }
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
}
