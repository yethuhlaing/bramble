"use client";

import {
    CharacterPortrait,
    portraitTone,
} from "@bramble/ui/components/brand/character-portrait";
import type { ResourceLink } from "@bramble/story";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { SquiggleWord } from "@/components/chrome/page";
import type { HomeChild } from "@/types/home";
import type {
    BriefNote,
    ComposedArc,
    GalleryScenario,
    StoryBrief,
} from "@/types/stories";
import { useTRPC } from "@/utils/trpc";

import { BlueprintStep } from "./blueprint-step";
import { RoutedStep, ScenarioTile } from "./composer-step";
import { ConversationStep, type ChatTurn } from "./conversation-step";
import { TemplateStep } from "./template-step";
import { BackLink, NOTE_LINK, PRIMARY, SHELL, TILE } from "./furniture";

/**
 * Making a story (W5, E17.1 and 17.5; ADR 0009).
 *
 * `Child → Conversation → Blueprint → Generate`, and the Blueprint is the
 * only screen between talking and making. Two doors open onto it:
 *
 *   - **the conversation**, which is the way in. The Guardian says what is
 *     going on, the product asks a couple of short things back about their
 *     child's week, and an agent then *writes the whole plan* from what they
 *     said — the title and what happens on each page.
 *   - **a template**, for a Guardian who would rather not talk to anything.
 *     It is a filled-in starting point, not a different kind of story: it
 *     prefills the Brief with what that situation usually involves, they
 *     change it, and from there it is composed exactly the same way.
 *
 * What is gone is the shelf as a destination. A conversation used to have to
 * land on a catalogue Scenario, and when it could not, it handed over to the
 * nearest two covers — so a family whose week did not match an entry got the
 * nearest entry anyway. There is no catalogue to land on now and no
 * fallback shelf, because there is nothing left to fall back from.
 *
 * Either way nothing is a form and nothing is final: the Blueprint is
 * corrected — the Brief, who is in it, the family's words, the plan itself —
 * as often as a Guardian likes before a Credit is spent.
 *
 * The semantics belong to the routers. `story.converse` gates every turn and
 * keeps the Brief; `story.plan` writes and rewrites the plan; `story.blueprint`
 * re-renders it for free; `story.start` / `story.generate` make the Story.
 * This validates nothing itself. The Story's own URL takes over from there,
 * because generation outlives this page.
 *
 * ADR 0004: the kind is always the Short Story here; the full Book is a
 * purchase moment (W7).
 */

export type StoryFlowProps = {
    children: HomeChild[];
    scenarios: GalleryScenario[];
    /** What the Home's Composer carried over, if anything. */
    initialSituation?: string;
};

type Stage =
    | { kind: "talk"; note?: string }
    | { kind: "routed"; resources: readonly ResourceLink[] }
    | { kind: "templates" }
    | { kind: "filling"; scenario: GalleryScenario }
    | { kind: "blueprint" };

/** The Situation a Story records: every Guardian line, within the limit. */
const SITUATION_MAX = 600;
function situationOf(transcript: ChatTurn[]): string {
    return transcript
        .filter((turn) => turn.role === "guardian")
        .map((turn) => turn.text)
        .join(" ")
        .slice(0, SITUATION_MAX)
        .trim();
}

export default function StoryFlow({
    children,
    scenarios,
    initialSituation = "",
}: StoryFlowProps) {
    const router = useRouter();
    const trpc = useTRPC();

    // One Child needs no choosing: the flow starts at the Conversation.
    const [childId, setChildId] = useState<string | null>(
        children.length === 1 ? (children[0]?.id ?? null) : null,
    );
    const [stage, setStage] = useState<Stage>({ kind: "talk" });

    /** The conversation itself. The browser holds it; `converse` is stateless. */
    const [transcript, setTranscript] = useState<ChatTurn[]>([]);
    const [draft, setDraft] = useState("");

    /**
     * Everything that is known about this Story. The Brief is what the
     * Conversation gathered or a Template prefilled; the Arc is what the
     * agent planned from it. Both travel to the server on every call, and
     * both come back re-checked.
     */
    const [brief, setBrief] = useState<StoryBrief | null>(null);
    const [arc, setArc] = useState<ComposedArc | null>(null);
    /** The Template this began from, if any. Provenance, nothing more. */
    const [templateId, setTemplateId] = useState<string | null>(null);

    const complain = (error: { message: string }) => toast.error(error.message);

    const converse = useMutation(
        trpc.story.converse.mutationOptions({ onError: complain }),
    );
    /**
     * Writing the plan. Costs a model call and no Credit: correcting the
     * Brief re-renders for free, and only coming back here pays.
     */
    const plan = useMutation(
        trpc.story.plan.mutationOptions({ onError: complain }),
    );
    /**
     * The Character Sheet is the Hero's likeness, and every Page is drawn
     * from it — so a Story cannot be started without one, and `story.start`
     * refuses outright. It is minted once per Profile Version and this call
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
    const working =
        ensureSheet.isPending || start.isPending || generate.isPending;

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
     * One Guardian turn. The line goes up straight away — it is theirs, and
     * waiting for the server to echo it would feel like a form submitting —
     * and comes back down only if the gate refuses it, because in that case
     * it never became anything.
     */
    async function say(text: string) {
        if (!childId) return;
        const next: ChatTurn[] = [...transcript, { role: "guardian", text }];
        setTranscript(next);
        setDraft("");

        const result = await converse.mutateAsync({
            childId,
            transcript: next,
            brief,
        });

        if (result.outcome === "routed") {
            setStage({ kind: "routed", resources: result.resources });
            return;
        }
        if (result.outcome === "rejected") {
            setTranscript(transcript);
            setDraft(text);
            toast.error(
                "We can't make a story from that. Try describing what your child is facing.",
            );
            return;
        }

        const withReply: ChatTurn[] = [
            ...next,
            { role: "agent", text: result.reply },
        ];
        setTranscript(withReply);
        setBrief(result.brief);

        if (result.outcome === "ready") {
            setTemplateId(null);
            setArc(null);
            // A conversation that got here again is a new telling: the plan
            // is written from what was said, and more has been said.
            planned.current = false;
            setStage({ kind: "blueprint" });
        }
    }

    /**
     * A Template, filled in. What the Guardian wrote under each prompt
     * becomes a note on the Brief under the same label, which is the only
     * thing a Template contributes: from here the Story is composed exactly
     * as a conversation's is (ADR 0009).
     */
    function openFilled(summary: string, notes: BriefNote[]) {
        if (stage.kind !== "filling") return;
        setBrief({ summary, notes });
        setTemplateId(stage.scenario.id);
        setArc(null);
        planned.current = false;
        setStage({ kind: "blueprint" });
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
            transcript: transcript.length > 0 ? transcript : undefined,
            templateId,
            revision:
                revisionInstruction && arc
                    ? { instruction: revisionInstruction, current: arc }
                    : undefined,
        });
        setArc(result.arc);
    }

    async function begin() {
        if (!childId || !brief || !arc) return;
        await ensureSheet.mutateAsync({ childId });
        const situation = situationOf(transcript);
        const story = await start.mutateAsync({
            childId,
            kind: "short",
            brief,
            arc,
            situation: situation.length >= 3 ? situation : undefined,
            templateId,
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
     * one from. A Guardian who then corrects the Brief gets the same plan
     * re-rendered for free; only "tell us what to change" asks the agent
     * again.
     */
    const planned = useRef(false);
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
     * What the Home's Composer carried over is the opening line, sent once.
     * A Guardian who already typed it there should not have to type it again.
     */
    const opened = useRef(false);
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

    if (children.length === 0) {
        return <NoChildYet />;
    }

    if (!childId) {
        return <ChildStep options={children} onPick={setChildId} />;
    }

    const child = children.find((item) => item.id === childId) ?? children[0]!;

    if (stage.kind === "routed") {
        return <RoutedStep resources={stage.resources} />;
    }

    if (stage.kind === "talk") {
        return (
            <ConversationStep
                childName={child.name}
                ageBand={child.ageBand}
                transcript={transcript}
                draft={draft}
                working={converse.isPending}
                knows={brief?.notes ?? []}
                note={stage.note}
                onBack={
                    children.length > 1 ? () => setChildId(null) : undefined
                }
                onDraftChange={setDraft}
                onSay={(text) => safely(say(text))}
                onTemplates={() => setStage({ kind: "templates" })}
            />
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
                onReady={openFilled}
            />
        );
    }

    if (!brief) {
        return <LoadingStory onBack={() => setStage({ kind: "talk" })} />;
    }

    return (
        <BlueprintStep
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
            onMake={() => safely(begin())}
        />
    );
}

/* ---------------------------------------------------------------- the steps */

function NoChildYet() {
    return (
        <main className={SHELL}>
            <header>
                <p className="hand text-coral text-xl">First things first —</p>
                <h1 className="mt-1 text-3xl">
                    A story needs someone to be about
                </h1>
                <p className="mt-2 text-muted-foreground">
                    Tell us who the hero is and the book can begin.
                </p>
            </header>
            <Link href="/children/new" className={`${PRIMARY} self-start`}>
                Make the first profile
            </Link>
            <BackLink />
        </main>
    );
}

function ChildStep({
    options,
    onPick,
}: {
    options: HomeChild[];
    onPick: (id: string) => void;
}) {
    return (
        <main className={SHELL}>
            <h1 className="text-3xl">
                Who is this <SquiggleWord>story</SquiggleWord> for?
            </h1>
            <ul className="grid gap-4 sm:grid-cols-2">
                {options.map((child) => (
                    <li key={child.id}>
                        <button
                            type="button"
                            onClick={() => onPick(child.id)}
                            className={`${TILE} flex items-center gap-4 px-5 py-4`}
                        >
                            <CharacterPortrait
                                tone={portraitTone(child.id)}
                                aria-hidden
                                role={undefined}
                                aria-label={undefined}
                                className="size-16 shrink-0"
                            />
                            <span className="font-display text-xl">
                                {child.name}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
            <BackLink />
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
            <header>
                <p className="hand text-coral text-xl">Ready-made —</p>
                <h1 className="mt-1 text-3xl">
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
            <h1 className="text-3xl">Opening the story…</h1>
            <BackLink onBack={onBack} />
        </main>
    );
}
