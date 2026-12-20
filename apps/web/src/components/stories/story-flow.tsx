"use client";

import type { ResourceLink } from "@bramble/story";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { conversationHref } from "@/components/chrome/nav";
import { SquiggleWord } from "@/components/chrome/page";
import type { FilmChoices } from "@/types/films";
import type { HomeChild } from "@/types/home";
import type {
    BriefNote,
    ChatTurn,
    ComposedArc,
    GalleryScenario,
    LoadedConversation,
    StoryBrief,
    ThreadSummary,
} from "@/types/stories";
import { useTRPC, useTRPCClient } from "@/utils/trpc";

import { BlueprintStep } from "./blueprint-step";
import { RoutedStep, ScenarioTile } from "./composer-step";
import { ConversationStep } from "./conversation-step";
import { TemplateStep } from "./template-step";
import { BackLink, NOTE_LINK, PRIMARY, SHELL } from "./furniture";
import { ThreadList } from "./thread-list";

/**
 * The Home is the Conversation (W5, E17.1 and 17.5; ADR 0009, ADR 0013
 * amended).
 *
 * `Conversation → Blueprint → Generate`, and the Blueprint is the only
 * screen between talking and making. The Guardian says what is going on,
 * the product asks back, an agent writes the plan — and **on the Blueprint,
 * and only there,** they choose whether it is made as a Book or a Film.
 * Choosing Film opens the Voice, Ambience and Story Setting choices a Film
 * needs; nothing else changes. One button makes whichever was chosen.
 *
 * Two doors open onto the Blueprint: the conversation, and a Template (a
 * filled-in starting point, not a different kind of story; ADR 0009). The
 * Child is named once, inside the Composer. The desk beside it lists every
 * open telling, Book and Film together.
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

type Stage =
    | { kind: "talk"; note?: string }
    | { kind: "routed"; resources: readonly ResourceLink[] }
    | { kind: "templates" }
    | { kind: "filling"; scenario: GalleryScenario }
    | { kind: "blueprint" };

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
    const [stage, setStage] = useState<Stage>(() => {
        if (
            conversation &&
            (conversation.arc || conversation.status === "ready")
        ) {
            return { kind: "blueprint" };
        }
        const picked = scenarios.find((item) => item.id === initialScenarioId);
        if (picked) return { kind: "filling", scenario: picked };
        return { kind: "talk" };
    });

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
        stage.kind === "filling" ? stage.scenario.id : templateId;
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
                                setStage({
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

                            if (result.outcome === "ready") {
                                setTemplateId(null);
                                setArc(null);
                                // A conversation that got here again is a
                                // new telling: the plan is written from
                                // what was said, and more has been said.
                                planned.current = false;
                                setStage({ kind: "blueprint" });
                            }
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
        if (stage.kind !== "filling" || !childId) return;
        const filled: StoryBrief = { summary, notes };
        const scenarioId = stage.scenario.id;

        setBrief(filled);
        setTemplateId(scenarioId);
        setArc(null);
        planned.current = false;
        setStage({ kind: "blueprint" });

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
                    ? { instruction: revisionInstruction, current: arc }
                    : undefined,
        });
        setArc(result.arc);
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
        if (stage.kind !== "blueprint") return;
        if (!brief || !childId) return;
        if (planned.current) return;
        planned.current = true;
        safely(writePlan());
        // Deliberately keyed on arriving at the Blueprint with a Brief.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stage.kind, childId, brief !== null]);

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

    /* ----------------------------------------------------------- screens */

    if (children.length === 0 || !childId) {
        return <NoChildYet />;
    }

    const child = children.find((item) => item.id === childId) ?? children[0]!;

    if (stage.kind === "routed") {
        return <RoutedStep resources={stage.resources} />;
    }

    if (stage.kind === "talk") {
        // Three quick starts suited to this kid's age; the whole catalogue
        // is one tap further.
        const suited = scenarios.filter((item) =>
            item.ageBands.includes(child.ageBand),
        );
        const quick = (suited.length > 0 ? suited : scenarios).slice(0, 3);
        const desk = threads.filter((thread) => thread.id !== conversationId);

        return (
            <Home desk={desk}>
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
                    note={stage.note}
                    quick={quick}
                    onDraftChange={setDraft}
                    onSay={(text) => safely(say(text))}
                    onTemplates={() => setStage({ kind: "templates" })}
                    onPickTemplate={(item) =>
                        setStage({ kind: "filling", scenario: item })
                    }
                />
            </Home>
        );
    }

    if (stage.kind === "templates") {
        return (
            <TemplatesStep
                childName={child.name}
                ageBand={child.ageBand}
                scenarios={scenarios}
                onPick={(item) => setStage({ kind: "filling", scenario: item })}
                onBack={() => setStage({ kind: "talk" })}
            />
        );
    }

    if (stage.kind === "filling") {
        return (
            <TemplateStep
                childName={child.name}
                scenario={stage.scenario}
                opening={templateQuery.data ?? null}
                onBack={() => setStage({ kind: "templates" })}
                onReady={(summary, notes) => safely(openFilled(summary, notes))}
            />
        );
    }

    if (!brief) {
        return <LoadingStory onBack={() => setStage({ kind: "talk" })} />;
    }

    return (
        <BlueprintStep
            form={form}
            formFixed={storyId !== null}
            onFormChange={pickForm}
            childId={childId}
            child={child}
            brief={brief}
            arc={arc}
            templateId={templateId}
            // Only a Template carries a notice: a Story composed from a
            // conversation has no catalogue entry to inherit one from, and
            // the per-turn gate is what stands in its place.
            safety={templateId ? (templateQuery.data?.safety ?? null) : null}
            composing={plan.isPending}
            working={working}
            onBriefChange={setBrief}
            onBack={() => setStage({ kind: "talk" })}
            onStartOver={() =>
                setStage({
                    kind: "talk",
                    note: "We've kept what you told us. Say a bit more and we'll plan it again.",
                })
            }
            onRevise={(instruction) => safely(writePlan(instruction))}
            onMake={(choices) => safely(begin(choices))}
        />
    );
}

/* ---------------------------------------------------------------- the steps */

/**
 * The Home's shape: the desk rail beside the Composer. On a wide screen the
 * desk is a column on the right; on a phone it is a drawer above the box,
 * so the Composer fills the screen.
 */
function Home({
    desk,
    children,
}: {
    desk: ThreadSummary[];
    children: React.ReactNode;
}) {
    return (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            {desk.length > 0 ? (
                <details className="border-rule border-b border-dashed px-5 py-3 lg:hidden">
                    <summary className="cursor-pointer text-sm font-semibold text-muted-foreground">
                        On the desk ({desk.length})
                    </summary>
                    <div className="pt-3">
                        <ThreadList threads={desk} withChildName title="" />
                    </div>
                </details>
            ) : null}
            {children}
            {desk.length > 0 ? (
                <aside className="border-rule hidden w-80 shrink-0 overflow-y-auto border-l border-dashed px-5 py-8 lg:block">
                    <ThreadList threads={desk} withChildName limit={12} />
                </aside>
            ) : null}
        </div>
    );
}

function NoChildYet() {
    return (
        <main className={SHELL}>
            <header>
                <p className="eyebrow text-coral">First things first</p>
                <h1 className="mt-2 text-3xl">
                    A story needs someone to be about
                </h1>
                <p className="mt-2 text-muted-foreground">
                    Tell us who the hero is and the story can begin.
                </p>
            </header>
            <Link href="/children/new" className={`${PRIMARY} self-start`}>
                Make the first profile
            </Link>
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
                <p className="eyebrow text-coral">Ready-made</p>
                <h1 className="mt-2 text-3xl">
                    Start from a <SquiggleWord>template</SquiggleWord> for{" "}
                    {childName}
                </h1>
                <p className="mt-2 text-muted-foreground">
                    Pick the one nearest to what is going on, fill in a few
                    things, and we&rsquo;ll write the plan around them. No
                    talking to anything required.
                </p>
            </header>

            {shelf.length === 0 ? (
                <p className="text-muted-foreground">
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

            <button
                type="button"
                onClick={onBack}
                className={`${NOTE_LINK} self-start`}
            >
                I&rsquo;d rather just say what&rsquo;s going on
            </button>
        </main>
    );
}

function LoadingStory({ onBack }: { onBack: () => void }) {
    return (
        <main className={SHELL}>
            <BackLink onBack={onBack} />
            <h1 className="text-3xl">Opening the story…</h1>
        </main>
    );
}
