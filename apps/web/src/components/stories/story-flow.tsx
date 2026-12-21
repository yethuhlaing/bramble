"use client";

import type { ResourceLink, ShapeId } from "@bramble/story";
import { Button } from "@bramble/ui/components/button";
import { LabelText } from "@bramble/ui/components/label-text";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { conversationHref } from "@/components/chrome/nav";
import type { FilmChoices } from "@/types/films";
import type { HomeChild } from "@/types/home";
import type {
    BriefNote,
    ChatTurn,
    ComposedArc,
    GalleryScenario,
    LoadedConversation,
    StoryBrief,
    StorylineView,
    ThreadSummary,
} from "@/types/stories";
import { useTRPC, useTRPCClient } from "@/utils/trpc";

import { BlueprintStep } from "./blueprint-step";
import { RoutedStep, ScenarioTile } from "./composer-step";
import { ConversationStep } from "./conversation-step";
import { TemplateStep } from "./template-step";
import { BackLink, SHELL } from "./furniture";
import { Workbench, type WorkbenchView } from "./workbench";

/**
 * The Home is the Conversation (W5, E17.1 and 17.5; ADR 0009, ADR 0013
 * amended).
 *
 * `Conversation → Blueprint → Generate`, and the Blueprint is the only
 * screen between talking and making. The Guardian says what is going on,
 * the product asks back, an agent writes the plan — and **on the Blueprint,
 * and only there,** they choose whether it is made as a Book or a Film.
 * Choosing Film opens the Voice and Ambience choices a Film needs; nothing
 * else changes. One button makes whichever was chosen.
 *
 * **The Conversation and the Blueprint are two views, not two stages.**
 * They used to be a sequence, and it was a trap at both ends. Reaching the
 * Blueprint unmounted the Conversation the instant an agent decided it had
 * heard enough — mid-sentence, from the Guardian's side — and stepping back
 * to say one more thing unmounted the Blueprint with no way forward to it
 * again short of reloading the page. Both are mounted now, side by side on
 * a wide screen and as two tabs on a phone (see `Workbench`), and the move
 * between them is free in both directions and never made on the Guardian's
 * behalf. What the agent's "enough" now does is *offer* the plan; what the
 * Guardian's "that's enough" does is ask for it (`story.ready`).
 *
 * Two doors open onto the Blueprint: the conversation, and a Template (a
 * filled-in starting point, not a different kind of story; ADR 0009). The
 * Child is named once, inside the Composer, which is also the only screen
 * that lists the other open tellings, Book and Film together.
 *
 * **The telling is kept.** The first thing said opens a thread, the URL
 * becomes that thread's address under the Home, and the server holds the
 * transcript, the Brief and the Form chosen. This component shows it, and
 * is rebuilt from the server on the way back in.
 *
 * The semantics belong to the routers. `story.converse*` gates every turn
 * and keeps the thread; `story.plan` writes the plan; `story.blueprint`
 * re-renders it for free; `story.chooseForm` remembers the choice;
 * `story.start` / `story.generate` make a Book; `film.start` forks the
 * thread and `film.confirmSettings` / `film.generate` make a Film. This
 * validates nothing itself.
 *
 * ADR 0004: the kind is always the Short Story here; the full Book is a
 * purchase moment (W7).
 */

export type StoryFlowProps = {
    children: HomeChild[];
    scenarios: GalleryScenario[];
    /** Every open telling, every Child: the desk. */
    threads?: ThreadSummary[];
    /** What an old link's Composer carried over, if anything. */
    initialSituation?: string;
    /** The Child this page already knows about: a thread's, or a link's. */
    initialChildId?: string | null;
    /** A Template picked before arriving, from an old link. */
    initialScenarioId?: string | null;
    /** A telling already under way, rebuilt by its own route. */
    conversation?: LoadedConversation | null;
};

export type StoryForm = "book" | "film";

/**
 * What has taken the whole screen, when something has.
 *
 * Crisis Routing and the Templates are not views of the telling: the first
 * ends it and the second has not begun one. They are the only things left
 * that replace the Workbench outright.
 */
type Overlay =
    | null
    | { kind: "routed"; resources: readonly ResourceLink[] }
    | { kind: "templates" }
    | { kind: "filling"; scenario: GalleryScenario };

/** The Storyline as the routers take it back: the lock is never sent. */
function storylineInput(storyline: StorylineView | null) {
    if (!storyline) return undefined;
    const { shape, premise, takeaway } = storyline;
    return { shape, premise, takeaway };
}

export default function StoryFlow({
    children,
    scenarios,
    threads = [],
    initialSituation = "",
    initialChildId = null,
    initialScenarioId = null,
    conversation = null,
}: StoryFlowProps) {
    const router = useRouter();
    const trpc = useTRPC();
    const client = useTRPCClient();

    /**
     * Who tonight is for: the Child named in the URL if it is one of theirs
     * (the routers would refuse anything else), else the Child of the most
     * recent telling, else the first. Never a question on its own screen.
     */
    const [childId, setChildId] = useState<string | null>(() => {
        const named = children.some((item) => item.id === initialChildId)
            ? initialChildId
            : null;
        return named ?? threads[0]?.childId ?? children[0]?.id ?? null;
    });
    /**
     * Whether there is a plan to look at.
     *
     * This is the thread's `ready`, and it is one-way on purpose: once a
     * plan has been drawn there is never a moment afterwards when the
     * Guardian is not allowed back to it. It gates the second view rather
     * than replacing the first, and it also gates the one model call on
     * this screen — `story.plan` costs something, so the Blueprint is not
     * opened speculatively half way through a conversation.
     */
    const [planOpen, setPlanOpen] = useState<boolean>(
        () =>
            conversation !== null &&
            (conversation.arc !== null || conversation.status === "ready"),
    );
    /**
     * Which of the two views is in front. Only consulted on a screen too
     * narrow to hold both; a wide one shows them together and ignores it.
     * A telling picked up again at its address opens on its plan, because
     * that is where it was left.
     */
    const [view, setView] = useState<WorkbenchView>(() =>
        conversation !== null &&
        (conversation.arc !== null || conversation.status === "ready")
            ? "plan"
            : "talk",
    );
    const [overlay, setOverlay] = useState<Overlay>(() => {
        const picked = scenarios.find((item) => item.id === initialScenarioId);
        return picked ? { kind: "filling", scenario: picked } : null;
    });
    /** Why the Guardian is back in the box: set when they ask to start over. */
    const [talkNote, setTalkNote] = useState<string | undefined>(undefined);
    /**
     * How many questions the last turn left room for. Shown under the box so
     * the end of the conversation is something a Guardian can see coming.
     */
    const [turnsLeft, setTurnsLeft] = useState<number | null>(null);
    /**
     * Bumped every time the plan on screen stops being the plan for what
     * has been said — a second "ready", a Template filled in, a Guardian
     * ending the talking by hand.
     *
     * The effect that writes the plan cannot be keyed on the Blueprint
     * being open any more, because it no longer opens and closes: a
     * Guardian who goes on talking from the plan reaches `ready` again
     * while it is already open, and nothing in `planOpen` or `brief !==
     * null` would have changed to re-run it. They would have sat watching
     * a spinner over a plan that was never going to be redrawn. This is
     * the thing that changed, said out loud.
     */
    const [planEpoch, setPlanEpoch] = useState(0);

    /**
     * The thread this telling belongs to. Null until the first thing is
     * said — the server opens one on that turn and hands back its id, and
     * the URL becomes that thread's without remounting the page.
     */
    const [conversationId, setConversationId] = useState<string | null>(
        conversation?.id ?? null,
    );
    /**
     * The Form chosen on the Blueprint. Read back from the thread on a
     * reload; `book` until chosen. Fixed once the thread has a Story.
     */
    const [form, setForm] = useState<StoryForm>(conversation?.form ?? "book");
    /**
     * A Film Story the thread already holds: a telling forked before this
     * visit (or by the old Film door), still a draft. A Book's is made at
     * the end, and a Film's at the fork.
     */
    const [storyId, setStoryId] = useState<string | null>(
        conversation?.form === "film" ? (conversation.storyId ?? null) : null,
    );

    /** The conversation as shown. The server's copy is the one that counts. */
    const [transcript, setTranscript] = useState<ChatTurn[]>(
        conversation?.transcript ?? [],
    );
    const [draft, setDraft] = useState("");
    /** The agent's reply as it is being written, before it is a turn. */
    const [streamed, setStreamed] = useState<string | null>(null);
    const [thinking, setThinking] = useState(false);

    /**
     * Everything that is known about this Story. The Brief is what the
     * Conversation gathered or a Template prefilled; the Arc is what the
     * agent planned from it. Both are the thread's, read back from it here.
     */
    const [brief, setBrief] = useState<StoryBrief | null>(
        conversation?.brief ?? null,
    );
    const [arc, setArc] = useState<ComposedArc | null>(
        (conversation?.arc as ComposedArc | null) ?? null,
    );
    /**
     * The Storyline written with the plan (SM3): the thread keeps it, with
     * the heavy-topic lock, and edits are written back there (SM5).
     */
    const [storyline, setStoryline] = useState<StorylineView | null>(
        conversation?.storyline ?? null,
    );
    /** The Template this began from, if any. Provenance, nothing more. */
    const [templateId, setTemplateId] = useState<string | null>(
        conversation?.templateId ?? null,
    );

    const complain = (error: { message: string }) => toast.error(error.message);

    /**
     * Writing the plan. Costs a model call and no Credit: correcting the
     * Brief re-renders for free, and only coming back here pays.
     */
    const plan = useMutation(
        trpc.story.plan.mutationOptions({ onError: complain }),
    );
    /** Recomposing the plan as another Shape (SM6). Free, like a change. */
    const reshape = useMutation(
        trpc.story.switchShape.mutationOptions({ onError: complain }),
    );
    const fromTemplate = useMutation(
        trpc.story.conversationFromTemplate.mutationOptions({
            onError: complain,
        }),
    );
    /** The Blueprint's choice, remembered on the thread for a reload. */
    const chooseForm = useMutation(
        trpc.story.chooseForm.mutationOptions({ onError: complain }),
    );
    /**
     * "That's enough — show me the plan." The other way a conversation
     * ends, and the only one the Guardian owns. Costs nothing by itself:
     * it ends the talking, and the Blueprint writes the plan as it would
     * have done had the agent ended it.
     */
    const finishTalking = useMutation(
        trpc.story.ready.mutationOptions({ onError: complain }),
    );
    /**
     * The Character Sheet is the Hero's likeness, and every Page is drawn
     * from it — so a Story cannot be started without one, and both starts
     * refuse outright. It is minted once per Profile Version and this call
     * returns the existing row when there is one, so the cost is paid on the
     * first Story after a Profile is written or edited, and never again.
     */
    const ensureSheet = useMutation(
        trpc.characterSheet.generate.mutationOptions({ onError: complain }),
    );
    const start = useMutation(
        trpc.story.start.mutationOptions({ onError: complain }),
    );
    const generate = useMutation(
        trpc.story.generate.mutationOptions({ onError: complain }),
    );
    /** The fork (ADR 0013): the thread becomes a Film and gets its Story. */
    const filmStart = useMutation(
        trpc.film.start.mutationOptions({ onError: complain }),
    );
    /**
     * The choices on the Blueprint, recorded on the thread at the button:
     * "Make the film" is the confirmation, and `film.generate` refuses a
     * thread that has not had one.
     */
    const filmConfirm = useMutation(
        trpc.film.confirmSettings.mutationOptions({ onError: complain }),
    );
    const filmGenerate = useMutation(
        trpc.film.generate.mutationOptions({ onError: complain }),
    );
    const working =
        ensureSheet.isPending ||
        start.isPending ||
        generate.isPending ||
        filmStart.isPending ||
        filmConfirm.isPending ||
        filmGenerate.isPending;

    /**
     * A Template's prefilled Brief and the prompts it suggests filling in.
     * Keyed on the Template rather than on the screen, so the notice it
     * carries is still there when the Blueprint asks for it two steps later.
     */
    const openTemplateId =
        overlay?.kind === "filling" ? overlay.scenario.id : templateId;
    const templateQuery = useQuery(
        trpc.story.template.queryOptions(
            {
                childId: childId ?? "",
                scenarioId: openTemplateId ?? "",
            },
            { enabled: childId !== null && openTemplateId !== null },
        ),
    );

    /* ------------------------------------------------------------ moves */

    /**
     * The thread's address, taken without remounting.
     *
     * `router.replace` would re-run the route and throw away everything on
     * screen mid-conversation. This only changes what the back button and
     * the address bar point at — which is the whole ask: the telling is
     * now somewhere a Guardian can return to.
     */
    function addressAs(id: string) {
        try {
            window.history.replaceState(null, "", conversationHref(id));
        } catch {
            // An address bar that will not be written to changes nothing
            // about the thread, which is already saved.
        }
    }

    /**
     * One Guardian turn, streamed.
     *
     * The line goes up straight away — it is theirs, and waiting for the
     * server to echo it would feel like a form submitting — and comes back
     * down only if the gate refuses it, because in that case it never
     * became anything.
     */
    async function say(text: string) {
        if (!childId || thinking) return;
        const before = transcript;
        setTranscript([...before, { role: "guardian", text }]);
        setDraft("");
        setThinking(true);
        setStreamed("");

        try {
            await new Promise<void>((resolve, reject) => {
                const sub = client.story.converseStream.subscribe(
                    { childId, conversationId, text },
                    {
                        onData(event) {
                            if (event.type === "opened") {
                                setConversationId(event.conversationId);
                                addressAs(event.conversationId);
                                return;
                            }
                            if (event.type === "delta") {
                                setStreamed(event.reply);
                                return;
                            }

                            const result = event.result;
                            setConversationId(result.conversationId);

                            if (result.outcome === "routed") {
                                setOverlay({
                                    kind: "routed",
                                    resources: result.resources,
                                });
                                return;
                            }
                            if (result.outcome === "rejected") {
                                setTranscript(before);
                                setDraft(text);
                                toast.error(
                                    "We can't make a story from that. Try describing what your child is facing.",
                                );
                                return;
                            }

                            setTranscript([
                                ...before,
                                { role: "guardian", text },
                                { role: "agent", text: result.reply },
                            ]);
                            setBrief(result.brief);

                            if (result.outcome === "asking") {
                                setTurnsLeft(result.turnsLeft);
                                return;
                            }

                            // The agent has heard enough. The plan is
                            // drawn and the second view opens — beside the
                            // conversation on a wide screen, and as a
                            // banner over the box on a narrow one. The
                            // Guardian is never moved to it: they are
                            // still mid-conversation and it is still
                            // theirs to leave.
                            setTurnsLeft(null);
                            setTalkNote(undefined);
                            setTemplateId(null);
                            setArc(null);
                            setStoryline(null);
                            // A conversation that got here again is a new
                            // telling: the plan is written from what was
                            // said, and more has been said.
                            planned.current = false;
                            setPlanEpoch((epoch) => epoch + 1);
                            setPlanOpen(true);
                        },
                        onError(error) {
                            sub.unsubscribe();
                            reject(error);
                        },
                        onComplete() {
                            resolve();
                        },
                    },
                );
            });
        } catch (error) {
            setTranscript(before);
            setDraft(text);
            toast.error(
                error instanceof Error
                    ? error.message
                    : "That did not get through. Try again.",
            );
        } finally {
            setThinking(false);
            setStreamed(null);
        }
    }

    /**
     * A Template, filled in. What the Guardian wrote under each prompt
     * becomes a note on the Brief under the same label, which is the only
     * thing a Template contributes: from here the Story is composed exactly
     * as a conversation's is (ADR 0009).
     *
     * It opens a thread too, so a telling that began from a Template has the
     * same address and the same way back as one that began from talking.
     */
    async function openFilled(summary: string, notes: BriefNote[]) {
        if (overlay?.kind !== "filling" || !childId) return;
        const filled: StoryBrief = { summary, notes };
        const scenarioId = overlay.scenario.id;

        setBrief(filled);
        setTemplateId(scenarioId);
        setArc(null);
        setStoryline(null);
        planned.current = false;
        setPlanEpoch((epoch) => epoch + 1);
        setPlanOpen(true);
        setView("plan");
        setOverlay(null);

        const opened = await fromTemplate.mutateAsync({
            childId,
            scenarioId,
            brief: filled,
        });
        setConversationId(opened.conversationId);
        addressAs(opened.conversationId);
    }

    /**
     * Asks the agent for the plan. Called once as soon as there is a Brief to
     * draw one from, and again only when a Guardian asks for a change — never
     * on an ordinary correction, which re-renders for free.
     */
    async function writePlan(revisionInstruction?: string) {
        if (!childId || !brief) return;
        const result = await plan.mutateAsync({
            childId,
            kind: "short",
            brief,
            conversationId,
            revision:
                revisionInstruction && arc
                    ? {
                          instruction: revisionInstruction,
                          current: arc,
                          storyline: storylineInput(storyline),
                      }
                    : undefined,
        });
        setArc(result.arc);
        setStoryline(result.storyline);
    }

    /**
     * The Guardian picks another kind of story. The server reads the
     * heavy-topic lock off the thread and refuses a locked one, so this
     * only ever asks; it never decides.
     */
    async function switchShape(shape: ShapeId) {
        if (!childId || !brief || !conversationId) return;
        const result = await reshape.mutateAsync({
            childId,
            kind: "short",
            brief,
            conversationId,
            shape,
        });
        setArc(result.arc);
        setStoryline(result.storyline);
    }

    /**
     * The Guardian ends the talking.
     *
     * Everything a conversation had already gathered is on the thread, so
     * this asks the server to call it ready and nothing more. On the way
     * back the plan is written from the Brief as it stands — thin, if they
     * stopped early, which they then correct for free.
     */
    async function finishNow() {
        if (!childId || !conversationId) return;
        const { brief: settled } = await finishTalking.mutateAsync({
            childId,
            conversationId,
        });
        setBrief(settled);
        setTurnsLeft(null);
        setTalkNote(undefined);
        setArc(null);
        setStoryline(null);
        planned.current = false;
        setPlanEpoch((epoch) => epoch + 1);
        setPlanOpen(true);
        setView("plan");
    }

    /**
     * Book or Film, chosen on the Blueprint. Free to change until the
     * button; the thread remembers it so a reload lands on the same choice.
     */
    function pickForm(next: StoryForm) {
        if (storyId) return;
        setForm(next);
        if (childId && conversationId) {
            chooseForm.mutate({ childId, conversationId, form: next });
        }
    }

    /**
     * The one button. A Book: start, generate, go to its screen. A Film:
     * fork the thread (made blind, ADR 0013), record the choices on screen,
     * generate, go to its screen. The Character Sheet is minted first either
     * way, because both starts refuse without one.
     */
    async function begin(choices: FilmChoices | null) {
        if (!childId || !brief || !arc) return;
        await ensureSheet.mutateAsync({ childId });

        if (form === "film") {
            if (!conversationId || !choices) {
                toast.error("This film's telling was lost. Start it again.");
                return;
            }
            const forked = await filmStart.mutateAsync({
                childId,
                conversationId,
                kind: "short",
            });
            setStoryId(forked.storyId);
            await filmConfirm.mutateAsync({
                childId,
                conversationId,
                ...choices,
            });
            await filmGenerate.mutateAsync({
                childId,
                storyId: forked.storyId,
            });
            router.push(`/films/${forked.storyId}?child=${childId}`);
            return;
        }

        const story = await start.mutateAsync({
            childId,
            kind: "short",
            brief,
            arc,
            conversationId,
            storyline: storylineInput(storyline),
        });
        await generate.mutateAsync({ childId, storyId: story.id });
        router.push(`/stories/${story.id}?child=${childId}`);
    }

    /**
     * `mutateAsync` rejects as well as calling `onError`, and these are called
     * from event handlers — an unhandled rejection would surface as a console
     * error on top of the toast the Guardian already saw.
     */
    const safely = (work: Promise<unknown>) => {
        work.catch(() => {});
    };

    /**
     * The plan is written once, when the Blueprint first has a Brief to draw
     * one from — unless the thread already remembers one, in which case
     * reopening it costs nothing. A Guardian who then corrects the Brief
     * gets the same plan re-rendered for free; only "tell us what to change"
     * asks the agent again.
     */
    const planned = useRef(arc !== null);
    useEffect(() => {
        if (!planOpen) return;
        if (!brief || !childId) return;
        if (planned.current) return;
        planned.current = true;
        safely(writePlan());
        // Deliberately keyed on the plan opening with a Brief to draw from,
        // and on every later moment that made the last plan stale.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [planOpen, childId, brief !== null, planEpoch]);

    /**
     * What an old link's `situation` carried over is the opening line, sent
     * once. A Guardian who already typed it should not have to type it again.
     */
    const opened = useRef(conversation !== null);
    useEffect(() => {
        if (opened.current) return;
        if (!childId) return;
        if (initialSituation.trim().length < 3) return;
        opened.current = true;
        safely(say(initialSituation.trim()));
        // Deliberately once, on the first render that has a Child.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [childId]);

    /* ------------------------------------------------------------- views */

    if (children.length === 0 || !childId) {
        return <NoChildYet />;
    }

    const child = children.find((item) => item.id === childId) ?? children[0]!;

    // Crisis Routing ends the telling; the Templates have not begun one.
    // Neither is a view of this thread, so both take the whole screen.
    if (overlay?.kind === "routed") {
        return <RoutedStep resources={overlay.resources} />;
    }

    if (overlay?.kind === "templates") {
        return (
            <TemplatesStep
                childName={child.name}
                ageBand={child.ageBand}
                scenarios={scenarios}
                onPick={(item) =>
                    setOverlay({ kind: "filling", scenario: item })
                }
                onBack={() => setOverlay(null)}
            />
        );
    }

    if (overlay?.kind === "filling") {
        return (
            <TemplateStep
                childName={child.name}
                scenario={overlay.scenario}
                opening={templateQuery.data ?? null}
                onBack={() => setOverlay({ kind: "templates" })}
                onReady={(summary, notes) => safely(openFilled(summary, notes))}
            />
        );
    }

    // Three quick starts suited to this kid's age; the whole catalogue is
    // one tap further.
    const suited = scenarios.filter((item) =>
        item.ageBands.includes(child.ageBand),
    );
    const quick = (suited.length > 0 ? suited : scenarios).slice(0, 3);
    /**
     * The other tellings, beside the Workbench — but only on the screen a
     * Guardian arrives at, never on a telling they have picked.
     *
     * The list is a way *in*. Once one is chosen the screen belongs to that
     * telling: a column of other tellings next to it is an invitation to
     * leave the thing just opened, and on the plan it was competing with
     * the Blueprint for the same column. The way back out is the nav, which
     * is always there. So the list is drawn while `conversation` is null —
     * the Composer, before anything has been picked — and nowhere else.
     */
    const desk = conversation
        ? []
        : threads.filter((thread) => thread.id !== conversationId);

    /**
     * Whether the Guardian may end the talking themselves. Not on an empty
     * box — there would be nothing to plan from — and not while a turn is
     * in flight, which would race the agent's own verdict.
     */
    const canFinish =
        conversationId !== null &&
        (brief?.summary.trim().length ?? 0) >= 3 &&
        !thinking;

    return (
        <Workbench
            desk={desk}
            view={view}
            onView={setView}
            planOpen={planOpen}
            talk={
                <ConversationStep
                    child={child}
                    children={children}
                    onPickChild={
                        transcript.length === 0 && !conversationId
                            ? setChildId
                            : undefined
                    }
                    transcript={transcript}
                    draft={draft}
                    working={thinking}
                    streamed={streamed}
                    knows={brief?.notes ?? []}
                    note={talkNote}
                    quick={quick}
                    turnsLeft={turnsLeft}
                    canFinish={canFinish}
                    finishing={finishTalking.isPending}
                    onFinish={() => safely(finishNow())}
                    planOpen={planOpen}
                    onOpenPlan={() => setView("plan")}
                    onDraftChange={setDraft}
                    onSay={(text) => safely(say(text))}
                    onTemplates={() => setOverlay({ kind: "templates" })}
                    onPickTemplate={(item) =>
                        setOverlay({ kind: "filling", scenario: item })
                    }
                />
            }
            plan={
                brief ? (
                    <BlueprintStep
                        form={form}
                        formFixed={storyId !== null}
                        onFormChange={pickForm}
                        childId={childId}
                        child={child}
                        conversationId={conversationId}
                        brief={brief}
                        arc={arc}
                        storyline={storyline}
                        onStorylineChange={setStoryline}
                        templateId={templateId}
                        // Only a Template carries a notice: a Story composed
                        // from a conversation has no catalogue entry to
                        // inherit one from, and the per-turn gate is what
                        // stands in its place.
                        safety={
                            templateId
                                ? (templateQuery.data?.safety ?? null)
                                : null
                        }
                        composing={plan.isPending || reshape.isPending}
                        working={working}
                        onBriefChange={setBrief}
                        // Only ever a way back on a screen showing one view
                        // at a time; beside the conversation it draws nothing.
                        onBack={() => setView("talk")}
                        onStartOver={() => {
                            setTalkNote(
                                "We've kept what you told us. Say a bit more and we'll plan it again.",
                            );
                            setView("talk");
                        }}
                        onRevise={(instruction) =>
                            safely(writePlan(instruction))
                        }
                        onSwitchShape={(shape) => safely(switchShape(shape))}
                        onMake={(choices) => safely(begin(choices))}
                    />
                ) : (
                    <LoadingStory onBack={() => setView("talk")} />
                )
            }
        />
    );
}

/* ---------------------------------------------------------------- the steps */

function NoChildYet() {
    return (
        <main className={SHELL}>
            <header>
                <LabelText>First things first</LabelText>
                <h1 className="type-h1 mt-3">
                    A story needs someone to be about
                </h1>
                <p className="mt-3 text-ink-2">
                    Tell us who the hero is and the story can begin.
                </p>
            </header>
            <Button
                size="lg"
                className="self-start"
                render={<Link href="/children/new" />}
            >
                Make the first profile
            </Button>
        </main>
    );
}

/**
 * The Templates (ADR 0009): a starting point for a Guardian who would rather
 * not talk to anything tonight.
 *
 * A Template is not a different kind of story and not a shelf of finished
 * books. Tapping one opens a few prompts with the usual shape of that
 * situation already filled in; the Guardian changes them to fit their child,
 * and the Story is composed from that exactly as a conversation's is. The
 * catalogue's only remaining job is knowing what a situation usually
 * involves.
 */
function TemplatesStep({
    childName,
    ageBand,
    scenarios,
    onPick,
    onBack,
}: {
    childName: string;
    ageBand?: string;
    scenarios: GalleryScenario[];
    onPick: (item: GalleryScenario) => void;
    onBack: () => void;
}) {
    // A Scenario authored for other Age Bands is not for this Child, so it is
    // not on the shelf at all — filtering beats explaining.
    const suited = ageBand
        ? scenarios.filter((item) => item.ageBands.includes(ageBand))
        : scenarios;
    const shelf = suited.length > 0 ? suited : scenarios;

    return (
        <main className={SHELL}>
            <BackLink onBack={onBack} label="Back to talking" />
            <header>
                <LabelText>Ready-made</LabelText>
                <h1 className="type-h1 mt-3">
                    Start from a template for {childName}
                </h1>
                <p className="mt-3 max-w-prose text-ink-2">
                    Pick the one nearest to what is going on, fill in a few
                    things, and we&rsquo;ll write the plan around them. No
                    talking to anything required.
                </p>
            </header>

            {shelf.length === 0 ? (
                <p className="text-ink-2">
                    The shelf is still being painted. Come back soon.
                </p>
            ) : (
                <ul className="grid gap-5 sm:grid-cols-2">
                    {shelf.map((item) => (
                        <li key={item.id}>
                            <ScenarioTile
                                item={item}
                                onPick={() => onPick(item)}
                            />
                        </li>
                    ))}
                </ul>
            )}

            <Button
                variant="ghost"
                size="sm"
                onClick={onBack}
                className="self-start"
            >
                I&rsquo;d rather just say what&rsquo;s going on
            </Button>
        </main>
    );
}

function LoadingStory({ onBack }: { onBack: () => void }) {
    return (
        <main className={SHELL}>
            <BackLink onBack={onBack} />
            <h1 className="type-h1">Opening the story…</h1>
        </main>
    );
}
