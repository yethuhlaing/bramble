"use client";

import {
    ChoiceMark,
    NoMark,
    YesMark,
} from "@bramble/ui/components/brand/choice-marks";
import {
    CharacterPortrait,
    portraitTone,
} from "@bramble/ui/components/brand/character-portrait";
import type { ResourceLink } from "@bramble/story";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { SquiggleWord } from "@/components/chrome/page";
import type { HomeChild } from "@/fixtures/home";
import {
    fixtureScenarioDetail,
    type ComposeMapped,
    type GalleryScenario,
    type ScenarioDetail,
    type StoryMappingInput,
} from "@/fixtures/stories";
import { useTRPC } from "@/utils/trpc";

import { BlueprintStep } from "./blueprint-step";
import { ChooseStep, ComposerStep, RoutedStep } from "./composer-step";
import { BackLink, NOTE_LINK, PRIMARY, SHELL, TILE } from "./furniture";

/**
 * Making a story, as a conversation rather than a form (W5, E17).
 *
 * `Child → Composer → Intake → Blueprint → Generate`. Who it is for; what is
 * going on, in the Guardian's own words, with the shelf beneath as examples;
 * the questions the text did not already answer; then the plan — what we
 * understood — to confirm or correct before anything is made. Each is one
 * screen with one decision on it.
 *
 * The semantics belong to the routers: `story.compose` gates and maps the
 * Situation and pre-fills the Intake, `story.blueprint` renders the plan
 * from the pinned Skeleton, `story.start` and `story.generate` make the
 * Story. This validates nothing itself. The Story's own URL takes over
 * from there (`/stories/[storyId]`), because generation outlives this page.
 *
 * ADR 0004: the kind is always the Short Skeleton here. The full Book is a
 * purchase moment (W7), not a radio button in the middle of Intake.
 */

export type StoryFlowProps = {
    children: HomeChild[];
    scenarios: GalleryScenario[];
    /** True when the Scenarios above are made up, so the screen can say so. */
    isFixture: boolean;
    /** What the Home's Composer carried over, if anything. */
    initialSituation?: string;
};

type Answers = Record<string, string | boolean>;

type Stage =
    | { kind: "compose"; note?: string }
    | { kind: "routed"; resources: readonly ResourceLink[] }
    | { kind: "choose"; result: ComposeMapped }
    | { kind: "intake" }
    | { kind: "blueprint" };

export default function StoryFlow({
    children,
    scenarios,
    isFixture,
    initialSituation = "",
}: StoryFlowProps) {
    const router = useRouter();
    const trpc = useTRPC();

    // One Child needs no choosing: the flow starts at the Composer instead.
    const [childId, setChildId] = useState<string | null>(
        children.length === 1 ? (children[0]?.id ?? null) : null,
    );
    const [stage, setStage] = useState<Stage>({ kind: "compose" });
    const [situation, setSituation] = useState(initialSituation);
    /** The Scenario, by slug, when it has to be fetched (a tap, an alternative). */
    const [slug, setSlug] = useState<string | null>(null);
    /** The Scenario as the Composer handed it over, questions included. */
    const [composed, setComposed] = useState<ComposeMapped["scenario"] | null>(
        null,
    );
    const [mapping, setMapping] = useState<StoryMappingInput | null>(null);
    const [answers, setAnswers] = useState<Answers>({});
    /** Keys the Situation already answered (17.4): shown as answered, not asked. */
    const [prefilled, setPrefilled] = useState<string[]>([]);
    const [questionIndex, setQuestionIndex] = useState(0);

    const scenarioQuery = useQuery(
        trpc.scenario.get.queryOptions(
            { slug: slug ?? "" },
            { enabled: !isFixture && slug !== null && composed === null },
        ),
    );

    const detail: ScenarioDetail | null = composed
        ? {
              ...composed,
              intakeQuestions: (composed.intakeQuestions ??
                  []) as ScenarioDetail["intakeQuestions"],
          }
        : isFixture
          ? slug
              ? fixtureScenarioDetail(slug)
              : null
          : scenarioQuery.data
            ? {
                  ...scenarioQuery.data,
                  intakeQuestions: (scenarioQuery.data.intakeQuestions ??
                      []) as ScenarioDetail["intakeQuestions"],
              }
            : null;

    const complain = (error: { message: string }) => toast.error(error.message);

    const compose = useMutation(
        trpc.story.compose.mutationOptions({ onError: complain }),
    );
    const prefill = useMutation(
        trpc.story.prefill.mutationOptions({ onError: complain }),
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

    /* ------------------------------------------------------------ moves */

    function resetAnswers(next: Answers, keys: string[]) {
        setAnswers(next);
        setPrefilled(keys);
        setQuestionIndex(0);
    }

    async function runCompose(text: string) {
        if (!childId) return;
        const result = await compose.mutateAsync({ childId, situation: text });
        if (result.outcome === "routed") {
            setStage({ kind: "routed", resources: result.resources });
            return;
        }
        if (result.outcome === "rejected") {
            toast.error(
                "We can't make a story from that. Try describing what your child is facing.",
            );
            return;
        }
        if (!result.confident) {
            setStage({ kind: "choose", result });
            return;
        }
        acceptMapped(result.scenario, result.mapping, result.prefill);
    }

    function acceptMapped(
        scenario: ComposeMapped["scenario"],
        nextMapping: StoryMappingInput,
        nextPrefill: Answers,
    ) {
        setComposed(scenario);
        setSlug(scenario.slug);
        setMapping(nextMapping);
        resetAnswers(nextPrefill, Object.keys(nextPrefill));
        setStage({ kind: "intake" });
    }

    /**
     * A cover tapped, with or without words in the box. The tap is the
     * Mapping (source "catalogue"); the words still pre-fill the Intake and
     * still travel on the Story as what was typed.
     */
    async function pickFromShelf(item: GalleryScenario) {
        setComposed(null);
        setSlug(item.slug);
        setMapping(null);
        resetAnswers({}, []);
        setStage({ kind: "intake" });
        if (childId && !isFixture && situation.trim().length >= 3) {
            const { prefill: found } = await prefill.mutateAsync({
                childId,
                scenarioId: item.id,
                situation: situation.trim(),
            });
            resetAnswers(found, Object.keys(found));
        }
    }

    /** One of the nearest two, chosen over what the Composer proposed. */
    async function pickAlternative(
        result: ComposeMapped,
        alternative: ComposeMapped["alternatives"][number],
    ) {
        setComposed(null);
        setSlug(alternative.slug);
        setMapping({
            source: "composer",
            scenarioId: alternative.id,
            slug: alternative.slug,
            confidence: alternative.confidence,
            overridden: true,
            proposedSlug: result.scenario.slug,
        });
        resetAnswers({}, []);
        setStage({ kind: "intake" });
        if (childId) {
            const { prefill: found } = await prefill.mutateAsync({
                childId,
                scenarioId: alternative.id,
                situation: situation.trim(),
            });
            resetAnswers(found, Object.keys(found));
        }
    }

    async function begin() {
        if (!childId || !detail) return;
        await ensureSheet.mutateAsync({ childId });
        const story = await start.mutateAsync({
            childId,
            scenarioId: detail.id,
            kind: "short",
            intakeAnswers: answers,
            situation:
                situation.trim().length >= 3 ? situation.trim() : undefined,
            mapping: mapping ?? undefined,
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

    if (stage.kind === "compose") {
        return (
            <ComposerStep
                childName={child.name}
                ageBand={child.ageBand}
                situation={situation}
                scenarios={scenarios}
                isFixture={isFixture}
                working={compose.isPending}
                note={stage.note}
                onBack={
                    children.length > 1 ? () => setChildId(null) : undefined
                }
                onSituationChange={setSituation}
                onCompose={(text) => safely(runCompose(text))}
                onPick={(item) => safely(pickFromShelf(item))}
            />
        );
    }

    if (stage.kind === "choose") {
        const { result } = stage;
        return (
            <ChooseStep
                childName={child.name}
                situation={situation}
                best={result.scenario}
                alternatives={result.alternatives}
                onPickBest={() =>
                    acceptMapped(
                        result.scenario,
                        result.mapping,
                        result.prefill,
                    )
                }
                onPickAlternative={(alternative) =>
                    safely(pickAlternative(result, alternative))
                }
                onNone={() =>
                    setStage({
                        kind: "compose",
                        note: "We've kept what you wrote. Say it another way, or pick a cover from the shelf.",
                    })
                }
            />
        );
    }

    if (!detail || prefill.isPending) {
        return <LoadingScenario onBack={() => setStage({ kind: "compose" })} />;
    }

    // The questions still to ask: everything the Situation did not answer.
    const order = detail.intakeQuestions.filter(
        (question) => !prefilled.includes(question.key),
    );

    const toBlueprint = () => setStage({ kind: "blueprint" });
    const changeAnswer = (key: string) => {
        const remaining = prefilled.filter((item) => item !== key);
        setPrefilled(remaining);
        const nextOrder = detail.intakeQuestions.filter(
            (question) => !remaining.includes(question.key),
        );
        setQuestionIndex(
            Math.max(
                0,
                nextOrder.findIndex((question) => question.key === key),
            ),
        );
        setStage({ kind: "intake" });
    };

    if (stage.kind === "blueprint" || order.length === 0) {
        return (
            <BlueprintStep
                childId={childId}
                child={child}
                detail={detail}
                answers={answers}
                mapping={mapping}
                isFixture={isFixture}
                working={working}
                onBack={() => {
                    if (order.length === 0) {
                        setStage({ kind: "compose" });
                    } else {
                        setQuestionIndex(order.length - 1);
                        setStage({ kind: "intake" });
                    }
                }}
                onChangeScenario={() => setStage({ kind: "compose" })}
                onChangeAnswer={changeAnswer}
                onMake={() => safely(begin())}
            />
        );
    }

    const advance = (next: Answers) => {
        setAnswers(next);
        if (questionIndex + 1 < order.length) {
            setQuestionIndex(questionIndex + 1);
        } else {
            toBlueprint();
        }
    };

    return (
        <IntakeStep
            scenario={detail}
            questions={order}
            index={questionIndex}
            answers={answers}
            prefilled={prefilled}
            onBack={() => {
                if (questionIndex === 0) {
                    setStage({ kind: "compose" });
                } else {
                    setQuestionIndex(questionIndex - 1);
                }
            }}
            onAnswer={(key, value) => advance({ ...answers, [key]: value })}
            onSkip={(key) => {
                // An optional question left blank is *absent*, not empty:
                // `validateIntakeAnswers` rejects an empty text answer.
                const { [key]: _skipped, ...rest } = answers;
                advance(rest);
            }}
            onChangePrefilled={changeAnswer}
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

function LoadingScenario({ onBack }: { onBack: () => void }) {
    return (
        <main className={SHELL}>
            <h1 className="text-3xl">Opening the Scenario…</h1>
            <BackLink onBack={onBack} />
        </main>
    );
}

/* -------------------------------------------------------------- the Intake */

function IntakeStep({
    scenario,
    questions,
    index,
    answers,
    prefilled,
    onBack,
    onAnswer,
    onSkip,
    onChangePrefilled,
}: {
    scenario: ScenarioDetail;
    /** The questions still to ask, in authored order. */
    questions: ScenarioDetail["intakeQuestions"];
    index: number;
    answers: Answers;
    prefilled: string[];
    onBack: () => void;
    onAnswer: (key: string, value: string | boolean) => void;
    onSkip: (key: string) => void;
    onChangePrefilled: (key: string) => void;
}) {
    const question = questions[index];
    if (!question) return null;

    const already = scenario.intakeQuestions.filter((item) =>
        prefilled.includes(item.key),
    );

    return (
        <main className={SHELL}>
            <Stepper total={questions.length} index={index} />

            {/*
                The Medical Disclaimer travels with the Intake, not just the
                cover: a Guardian who tapped through the gallery quickly must
                still meet it before answering anything (S14).
            */}
            {scenario.safety ? <SafetyNotice safety={scenario.safety} /> : null}

            {/* What the Situation already answered (17.4): shown, never asked. */}
            {already.length > 0 ? (
                <aside className="sketch-line bg-sage-soft rounded-2xl px-5 py-4">
                    <p className="hand text-ink text-lg">
                        From what you wrote —
                    </p>
                    <ul className="mt-1 flex flex-col gap-1">
                        {already.map((item) => (
                            <li
                                key={item.key}
                                className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm"
                            >
                                <span>
                                    <span className="text-muted-foreground">
                                        {item.label}{" "}
                                    </span>
                                    <span className="font-semibold">
                                        {typeof answers[item.key] === "boolean"
                                            ? answers[item.key]
                                                ? "Yes"
                                                : "Not yet"
                                            : String(answers[item.key] ?? "")}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onChangePrefilled(item.key)}
                                    className={NOTE_LINK}
                                >
                                    Change
                                </button>
                            </li>
                        ))}
                    </ul>
                </aside>
            ) : null}

            <h1 className="text-balance text-3xl sm:text-4xl">
                {question.label}
            </h1>

            <AnswerField
                key={question.key}
                question={question}
                value={answers[question.key]}
                last={index === questions.length - 1}
                onAnswer={(value) => onAnswer(question.key, value)}
            />

            <div className="mt-auto flex items-center gap-4">
                <BackLink onBack={onBack} />
                {question.required ? null : (
                    <button
                        type="button"
                        onClick={() => onSkip(question.key)}
                        className={NOTE_LINK}
                    >
                        Skip
                    </button>
                )}
            </div>
        </main>
    );
}

/** The visual stepper: drawn beads on a thread, not a progress bar. */
function Stepper({ total, index }: { total: number; index: number }) {
    return (
        <div className="flex items-center gap-2" aria-hidden>
            {Array.from({ length: total }, (_, position) => (
                <span
                    key={position}
                    className={`sketch-line h-3 flex-1 rounded-full transition duration-base ease-gentle ${
                        position < index
                            ? "bg-sage"
                            : position === index
                              ? "bg-coral"
                              : "bg-paper"
                    }`}
                />
            ))}
            <span className="sr-only">
                Question {index + 1} of {total}
            </span>
        </div>
    );
}

function SafetyNotice({
    safety,
}: {
    safety: NonNullable<ScenarioDetail["safety"]>;
}) {
    return (
        <aside className="sketch-line bg-sun-soft rounded-2xl px-5 py-4">
            <p className="text-sm">{safety.medicalDisclaimer}</p>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                {safety.resources.map((resource) => (
                    <li key={resource.name}>
                        {resource.url ? (
                            <a
                                href={resource.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sm font-semibold underline underline-offset-4"
                            >
                                {resource.name}
                            </a>
                        ) : (
                            <span className="text-sm font-semibold">
                                {resource.name}
                                {resource.phone ? ` — ${resource.phone}` : ""}
                            </span>
                        )}
                    </li>
                ))}
            </ul>
        </aside>
    );
}

/**
 * One question's answer. A pick (select, yes/no) commits on tap and carries
 * the Guardian to the next screen in one thumb movement; typed answers need a
 * confirm, because there is no way to know they have finished typing.
 */
function AnswerField({
    question,
    value,
    last,
    onAnswer,
}: {
    question: ScenarioDetail["intakeQuestions"][number];
    value: string | boolean | undefined;
    last: boolean;
    onAnswer: (value: string | boolean) => void;
}) {
    const [typed, setTyped] = useState(typeof value === "string" ? value : "");

    if (question.type === "select") {
        return (
            <ul className="grid gap-4 sm:grid-cols-2">
                {(question.options ?? []).map((option, position) => (
                    <li key={option}>
                        <button
                            type="button"
                            onClick={() => onAnswer(option)}
                            aria-pressed={value === option}
                            className={`${TILE} flex items-center gap-4 px-5 py-5 ${
                                value === option ? "bg-coral-soft" : ""
                            }`}
                        >
                            <ChoiceMark
                                index={position}
                                className="size-12 shrink-0"
                            />
                            <span className="font-display text-xl">
                                {option}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        );
    }

    if (question.type === "boolean") {
        return (
            <div className="grid grid-cols-2 gap-4">
                {([true, false] as const).map((answer) => (
                    <button
                        key={String(answer)}
                        type="button"
                        onClick={() => onAnswer(answer)}
                        aria-pressed={value === answer}
                        className={`${TILE} flex flex-col items-center gap-3 px-5 py-8 ${
                            value === answer ? "bg-coral-soft" : ""
                        }`}
                    >
                        {answer ? (
                            <YesMark className="size-14" />
                        ) : (
                            <NoMark className="size-14" />
                        )}
                        <span className="font-display text-xl">
                            {answer ? "Yes" : "Not yet"}
                        </span>
                    </button>
                ))}
            </div>
        );
    }

    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
                event.preventDefault();
                if (typed.trim()) onAnswer(typed);
            }}
        >
            <input
                type={question.type === "date" ? "date" : "text"}
                value={typed}
                autoFocus
                enterKeyHint={last ? "go" : "next"}
                onChange={(event) => setTyped(event.target.value)}
                aria-label={question.label}
                className="sketch-line bg-card w-full rounded-2xl px-5 py-4 font-display text-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button
                type="submit"
                disabled={!typed.trim()}
                className={`${PRIMARY} self-start`}
            >
                {last ? "See the plan" : "Next"}
            </button>
        </form>
    );
}
