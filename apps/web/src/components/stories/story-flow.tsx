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
    ComposedPlan,
    ConverseScenario,
    ConverseStuck,
    GalleryScenario,
    ScenarioDetail,
    StoryMappingInput,
} from "@/types/stories";
import { useTRPC } from "@/utils/trpc";

import { BlueprintStep } from "./blueprint-step";
import { ChooseStep, RoutedStep, ScenarioTile } from "./composer-step";
import { ConversationStep, type ChatTurn } from "./conversation-step";
import { BackLink, NOTE_LINK, PRIMARY, SHELL, TILE } from "./furniture";

/**
 * Making a story (W5, E17.1 and 17.5, revised).
 *
 * `Child → Conversation → Blueprint → Generate`, and the Blueprint is the
 * only screen between talking and making. Two doors open onto it:
 *
 *   - **the conversation**, which is the way in. The Guardian says what is
 *     going on, the product asks a couple of short things back, and then an
 *     agent *writes the plan* for this Child from what they said.
 *   - **a template**, for a Guardian who would rather not talk to anything.
 *     The same Blueprint opens with the authored plan and whatever the
 *     Scenario still needs, every field editable in place.
 *
 * Either way nothing is a form and nothing is final: the Blueprint is
 * corrected — answers, who is in it, the family's words, the plan itself —
 * as often as a Guardian likes before a Credit is spent.
 *
 * The semantics belong to the routers. `story.converse` gates every turn and
 * resolves the Scenario; `story.plan` writes and rewrites the Blueprint;
 * `story.blueprint` re-renders it for free; `story.start` / `story.generate`
 * make the Story. This validates nothing itself. The Story's own URL takes
 * over from there, because generation outlives this page.
 *
 * ADR 0006 holds: the Scenario is still chosen from the catalogue and the
 * arc is still the pinned Skeleton's Beats in their order. What is new is
 * who writes each Beat's plan line. ADR 0004: the kind is always the Short
 * Skeleton here; the full Book is a purchase moment (W7).
 */

export type StoryFlowProps = {
    children: HomeChild[];
    scenarios: GalleryScenario[];
    /** What the Home's Composer carried over, if anything. */
    initialSituation?: string;
};

type Answers = Record<string, string | boolean>;

type Stage =
    | { kind: "talk"; note?: string }
    | { kind: "routed"; resources: readonly ResourceLink[] }
    | { kind: "choose"; stuck: ConverseStuck }
    | { kind: "templates" }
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
    /** The Scenario the conversation is heading towards, by slug. */
    const [leadingSlug, setLeadingSlug] = useState<string | null>(null);
    /** The authored questions still unanswered, as the server last said. */
    const [outstanding, setOutstanding] = useState<
        { key: string; label: string }[]
    >([]);

    /** The Scenario as the conversation handed it over, questions included. */
    const [settled, setSettled] = useState<ConverseScenario | null>(null);
    /** The Scenario by slug, when it has to be fetched (a template tap). */
    const [slug, setSlug] = useState<string | null>(null);
    const [mapping, setMapping] = useState<StoryMappingInput | null>(null);
    const [answers, setAnswers] = useState<Answers>({});
    /** What the agent planned. Empty until `plan` has written something. */
    const [composed, setComposed] = useState<ComposedPlan>([]);

    const scenarioQuery = useQuery(
        trpc.scenario.get.queryOptions(
            { slug: slug ?? "" },
            { enabled: slug !== null && settled === null },
        ),
    );

    const detail: ScenarioDetail | null = settled
        ? {
              ...settled,
              intakeQuestions: (settled.intakeQuestions ??
                  []) as ScenarioDetail["intakeQuestions"],
          }
        : scenarioQuery.data
          ? {
                ...scenarioQuery.data,
                intakeQuestions: (scenarioQuery.data.intakeQuestions ??
                    []) as ScenarioDetail["intakeQuestions"],
            }
          : null;

    const complain = (error: { message: string }) => toast.error(error.message);

    const converse = useMutation(
        trpc.story.converse.mutationOptions({ onError: complain }),
    );
    const prefill = useMutation(
        trpc.story.prefill.mutationOptions({ onError: complain }),
    );
    /**
     * Writing the Blueprint. Costs a model call and no Credit: correcting an
     * answer re-renders for free, and only coming back here pays.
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

    /** What the Scenario still needs before any plan can be drawn. */
    const missingRequired = (detail?.intakeQuestions ?? []).filter(
        (question) => question.required && answers[question.key] === undefined,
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
            leadingSlug,
            answers,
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

        if (result.outcome === "ready") {
            setSettled(result.scenario);
            setSlug(result.scenario.slug);
            setMapping(result.mapping);
            setAnswers(result.answers);
            setOutstanding([]);
            setComposed([]);
            // A conversation that landed again is a new telling, even when
            // it lands on the Scenario it landed on before: the plan is
            // written from what was said, and more has been said.
            planned.current = null;
            setStage({ kind: "blueprint" });
            return;
        }

        if (result.outcome === "stuck") {
            setAnswers(result.answers);
            setStage({ kind: "choose", stuck: result });
            return;
        }

        setLeadingSlug(result.leadingSlug ?? null);
        setAnswers(result.answers);
        setOutstanding(result.outstanding);
    }

    /**
     * A template, or a Scenario chosen off the fallback shelf. The tap is
     * the Mapping (source "catalogue" when it is a template or the nearest
     * match, "composer" overridden when it is one of the alternatives);
     * anything already said still pre-fills the answers and still travels on
     * the Story as the Situation.
     */
    async function pickScenario(
        item: GalleryScenario,
        over?: { proposedSlug: string; confidence: number },
    ) {
        setSettled(null);
        setSlug(item.slug);
        setMapping(
            over
                ? {
                      source: "composer",
                      scenarioId: item.id,
                      slug: item.slug,
                      confidence: over.confidence,
                      overridden: true,
                      proposedSlug: over.proposedSlug,
                  }
                : null,
        );
        setAnswers({});
        setComposed([]);
        planned.current = null;
        setStage({ kind: "blueprint" });

        const situation = situationOf(transcript);
        if (childId && situation.length >= 3) {
            const { prefill: found } = await prefill.mutateAsync({
                childId,
                scenarioId: item.id,
                situation,
            });
            setAnswers(found);
        }
    }

    /**
     * Asks the agent for the plan. Called once per Scenario, as soon as
     * enough is known to draw one, and again only when a Guardian asks for a
     * change — never on an ordinary correction, which re-renders for free.
     */
    async function writePlan(revisionInstruction?: string) {
        if (!childId || !detail) return;
        const situation = situationOf(transcript);
        const result = await plan.mutateAsync({
            childId,
            scenarioId: detail.id,
            kind: "short",
            intakeAnswers: answers,
            mapping: mapping ?? undefined,
            transcript: transcript.length > 0 ? transcript : undefined,
            situation:
                transcript.length === 0 && situation.length >= 3
                    ? situation
                    : undefined,
            revision: revisionInstruction
                ? { instruction: revisionInstruction, current: composed }
                : undefined,
        });
        setComposed(result.composed);
    }

    async function begin() {
        if (!childId || !detail) return;
        await ensureSheet.mutateAsync({ childId });
        const situation = situationOf(transcript);
        const story = await start.mutateAsync({
            childId,
            scenarioId: detail.id,
            kind: "short",
            intakeAnswers: answers,
            situation: situation.length >= 3 ? situation : undefined,
            mapping: mapping ?? undefined,
            composed: composed.length > 0 ? composed : undefined,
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
     * The plan is written once per Scenario, when the Blueprint first has
     * enough to draw one. A Guardian who then changes an answer gets the
     * same plan re-rendered for free; only "tell us what to change" asks the
     * agent again. Keyed by Scenario so picking a different one re-plans.
     */
    const planned = useRef<string | null>(null);
    useEffect(() => {
        if (stage.kind !== "blueprint") return;
        if (!detail || !childId) return;
        if (missingRequired.length > 0) return;
        if (planned.current === detail.id) return;
        planned.current = detail.id;
        safely(writePlan());
        // Deliberately keyed on the Scenario and on having enough to plan.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stage.kind, detail?.id, childId, missingRequired.length]);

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
                outstanding={outstanding}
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
                onPick={(item) => safely(pickScenario(item))}
                onBack={() => setStage({ kind: "talk" })}
            />
        );
    }

    if (stage.kind === "choose") {
        const { stuck } = stage;
        return (
            <ChooseStep
                childName={child.name}
                situation={situationOf(transcript)}
                best={stuck.best}
                alternatives={stuck.alternatives}
                onPickBest={() => safely(pickScenario(stuck.best))}
                onPickAlternative={(alternative) =>
                    safely(
                        pickScenario(alternative, {
                            proposedSlug: stuck.best.slug,
                            confidence: alternative.confidence,
                        }),
                    )
                }
                onNone={() =>
                    setStage({
                        kind: "talk",
                        note: "We've kept what you told us. Say it another way and we'll try again.",
                    })
                }
            />
        );
    }

    if (!detail || prefill.isPending) {
        return <LoadingScenario onBack={() => setStage({ kind: "talk" })} />;
    }

    return (
        <BlueprintStep
            childId={childId}
            child={child}
            detail={detail}
            answers={answers}
            composed={composed}
            composing={plan.isPending}
            mapping={mapping}
            working={working}
            onAnswersChange={setAnswers}
            onBack={() => setStage({ kind: "talk" })}
            onChangeScenario={() =>
                setStage({
                    kind: "talk",
                    note: "Tell us more and we'll look again.",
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
 * The templates (E17.5, revised): ready-made stories for a Guardian who
 * would rather not talk to anything tonight.
 *
 * A template is a Scenario with its authored plan — the same six Beats, the
 * same clinical spine — and it opens straight onto the Blueprint, where
 * every part of it is still theirs to change. It is the second door, not the
 * fallback: the fallback is the `stuck` shelf, which looks the same and
 * means something different.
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
                    Pick a <SquiggleWord>story</SquiggleWord> for {childName}
                </h1>
                <p className="mt-2 text-muted-foreground">
                    Every one of these is a plan you can change before it is
                    made. No talking to anything required.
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

function LoadingScenario({ onBack }: { onBack: () => void }) {
    return (
        <main className={SHELL}>
            <h1 className="text-3xl">Opening the story…</h1>
            <BackLink onBack={onBack} />
        </main>
    );
}
