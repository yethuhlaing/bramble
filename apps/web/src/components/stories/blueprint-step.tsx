"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { SquiggleWord } from "@/components/chrome/page";
import type { HomeChild } from "@/types/home";
import type {
    BlueprintView,
    ComposedPlan,
    ScenarioDetail,
    StoryMappingInput,
} from "@/types/stories";
import { useTRPC } from "@/utils/trpc";

import { BackLink, NOTE_LINK, PRIMARY, QUIET, SHELL } from "./furniture";

/**
 * The Blueprint (E17.5, 17.6, revised): what we understood, before anything
 * is made — and the one screen a Story is configured on.
 *
 * Two doors open onto it. A Guardian who talked arrives with a plan an agent
 * wrote from their own words; a Guardian who tapped a template arrives with
 * the authored plan and the questions it still needs. Both land here, and
 * both leave from the same button.
 *
 * Everything on it is changeable and nothing costs a Credit: answers, who is
 * in it, the family's words and the plan itself. `story.blueprint` is a
 * query with no model behind it, so correcting an answer redraws the plan
 * for free. Only "Ask for a change" goes back to the agent, and only "Make
 * the story" spends anything.
 *
 * The Lexicon (E18.1) is captured here, inline, and nowhere on first run
 * (ADR 0008): a Guardian reading "Using: your words" is the moment they
 * think of one.
 */

const LEXICON_MAX_TERMS = 6;

type Answers = Record<string, string | boolean>;

export function BlueprintStep({
    childId,
    child,
    detail,
    answers,
    composed,
    composing,
    mapping,
    working,
    onAnswersChange,
    onBack,
    onChangeScenario,
    onRevise,
    onMake,
}: {
    childId: string;
    child: HomeChild;
    detail: ScenarioDetail;
    answers: Answers;
    /** What the agent planned, when it has. Empty for a template Blueprint. */
    composed: ComposedPlan;
    /** The agent is writing or rewriting the plan right now. */
    composing: boolean;
    mapping: StoryMappingInput | null;
    working: boolean;
    onAnswersChange: (answers: Answers) => void;
    onBack: () => void;
    onChangeScenario: () => void;
    /** Hands a Guardian's correction back to the agent. */
    onRevise: (instruction: string) => void;
    onMake: () => void;
}) {
    const trpc = useTRPC();
    const queryClient = useQueryClient();

    /**
     * What the Scenario still needs before a plan can be drawn at all. A
     * template Blueprint usually opens with some of these; a conversation
     * almost never does, because the agent asked them.
     */
    const missing = detail.intakeQuestions.filter(
        (question) => question.required && answers[question.key] === undefined,
    );

    const query = useQuery(
        trpc.story.blueprint.queryOptions(
            {
                childId,
                scenarioId: detail.id,
                kind: "short",
                intakeAnswers: answers,
                mapping: mapping ?? undefined,
                composed: composed.length > 0 ? composed : undefined,
            },
            { enabled: missing.length === 0 },
        ),
    );
    const view: BlueprintView | null = query.data ?? null;

    /**
     * A new family word is a new Profile Version (ADR 0002, 0007), and the
     * Blueprint is rendered from the current one, so re-reading the plan is
     * the whole update.
     */
    const saveLexicon = useMutation(
        trpc.child.update.mutationOptions({
            onSuccess: () =>
                queryClient.invalidateQueries({
                    queryKey: trpc.story.blueprint.queryKey(),
                }),
            onError: (error) => toast.error(error.message),
        }),
    );

    const answer = (key: string, value: string | boolean) =>
        onAnswersChange({ ...answers, [key]: value });

    const clear = (key: string) => {
        // An optional answer left blank is *absent*, not empty:
        // `validateIntakeAnswers` rejects an empty text answer.
        const { [key]: _cleared, ...rest } = answers;
        onAnswersChange(rest);
    };

    /* ---------------------------------------------- before a plan can exist */

    if (missing.length > 0) {
        return (
            <main className={SHELL}>
                <header>
                    <p className="hand text-coral text-xl">
                        Nearly — just this first
                    </p>
                    <h1 className="mt-1 text-3xl">
                        {detail.title} for{" "}
                        <SquiggleWord>{child.name}</SquiggleWord>
                    </h1>
                    <p className="mt-2 text-muted-foreground">
                        {missing.length === 1
                            ? "One thing we need, then you'll see the whole plan."
                            : `${missing.length} quick things, then you'll see the whole plan.`}
                    </p>
                </header>

                {detail.safety ? <SafetyNotice safety={detail.safety} /> : null}

                <div className="flex flex-col gap-7">
                    {missing.map((question) => (
                        <AnswerField
                            key={question.key}
                            question={question}
                            value={answers[question.key]}
                            onAnswer={(value) => answer(question.key, value)}
                        />
                    ))}
                </div>

                <BackLink onBack={onBack} />
            </main>
        );
    }

    /* --------------------------------------------------- drawing the plan */

    if (!view) {
        return (
            <main className={SHELL}>
                <p className="hand text-coral text-xl">One moment —</p>
                <h1 className="text-3xl">
                    {query.error
                        ? "That plan would not hold together"
                        : "Drawing up the plan…"}
                </h1>
                {query.error ? (
                    <>
                        <p className="text-muted-foreground">
                            {query.error.message}
                        </p>
                        <button
                            type="button"
                            onClick={onChangeScenario}
                            className={PRIMARY}
                        >
                            Try a different story
                        </button>
                    </>
                ) : null}
                <BackLink onBack={onBack} />
            </main>
        );
    }

    const { blueprint, safety } = view;
    const reached =
        blueprint.scenario.source === "composer"
            ? blueprint.scenario.overridden
                ? "you chose it from what we offered"
                : "matched from what you told us"
            : "started from a template";

    const questionsByKey = new Map(
        detail.intakeQuestions.map((question) => [question.key, question]),
    );

    return (
        <main className={SHELL}>
            <header>
                <p className="hand text-coral text-xl">Before we make it —</p>
                <h1 className="mt-1 text-3xl">
                    Here&rsquo;s the <SquiggleWord>plan</SquiggleWord> for{" "}
                    {child.name}
                </h1>
                <p className="mt-2 text-muted-foreground">
                    Change anything that is not right; nothing is made until you
                    say so.
                </p>
            </header>

            {safety ? <SafetyNotice safety={safety} /> : null}

            <dl className="sketch-panel divide-rule flex flex-col divide-y divide-dashed">
                <Row
                    term="Story"
                    action={
                        <button
                            type="button"
                            onClick={onChangeScenario}
                            className={NOTE_LINK}
                        >
                            Change
                        </button>
                    }
                >
                    <span className="font-display text-xl">
                        {blueprint.scenario.title}
                    </span>
                    <span className="text-muted-foreground block text-sm">
                        {reached}
                    </span>
                </Row>

                <Row
                    term="Who's in it"
                    action={
                        <Link
                            href={`/children/${childId}`}
                            className={NOTE_LINK}
                        >
                            Change
                        </Link>
                    }
                >
                    {blueprint.cast.join(", ")}
                </Row>

                <Row term="The arc">
                    <Arc
                        childName={child.name}
                        arc={blueprint.arc}
                        composed={blueprint.composed === true}
                        composing={composing}
                        onRevise={onRevise}
                    />
                </Row>

                <Row term="What it's doing">{blueprint.doing}</Row>

                {detail.intakeQuestions.length > 0 ? (
                    <Row term="What you told us">
                        <AnswerList
                            questions={detail.intakeQuestions}
                            answers={answers}
                            labels={questionsByKey}
                            onAnswer={answer}
                            onClear={clear}
                        />
                    </Row>
                ) : null}

                <Row term="Your words">
                    <LexiconEditor
                        childName={child.name}
                        lexicon={blueprint.lexicon}
                        busy={saveLexicon.isPending}
                        onSave={(lexicon) =>
                            saveLexicon.mutate({ childId, lexicon })
                        }
                    />
                </Row>
            </dl>

            <div className="mt-auto flex flex-wrap items-center gap-5">
                <button
                    type="button"
                    onClick={onMake}
                    disabled={working || composing}
                    className={PRIMARY}
                >
                    {working ? "Off to the drawing desk…" : "Make the story"}
                </button>
                <BackLink onBack={onBack} />
            </div>
        </main>
    );
}

/**
 * The arc, and the one place a Guardian can talk back to the plan.
 *
 * A composed plan says so, because "a model wrote this" and "a clinician
 * wrote this" are different promises and the Guardian is entitled to know
 * which they are reading. Asking for a change goes back to the agent — the
 * only thing on this screen that does — and rewrites the whole plan with
 * that change applied.
 */
function Arc({
    childName,
    arc,
    composed,
    composing,
    onRevise,
}: {
    childName: string;
    arc: BlueprintView["blueprint"]["arc"];
    composed: boolean;
    composing: boolean;
    onRevise: (instruction: string) => void;
}) {
    const [asking, setAsking] = useState(false);
    const [instruction, setInstruction] = useState("");

    return (
        <div className="flex flex-col gap-4">
            <p className="text-muted-foreground text-sm">
                {composed
                    ? `Written for ${childName}, from what you told us.`
                    : "The standard plan for this story."}
            </p>

            <ol
                className={`flex flex-col gap-2 transition duration-base ease-gentle ${
                    composing ? "opacity-50" : ""
                }`}
            >
                {arc.map((step, index) => (
                    <li key={step.beatId} className="flex gap-3">
                        <span className="hand text-coral w-5 shrink-0 text-right">
                            {index + 1}
                        </span>
                        <span>
                            <span className="block text-sm font-semibold">
                                {step.label}
                            </span>
                            <span className="text-muted-foreground block text-sm">
                                {step.line}
                            </span>
                        </span>
                    </li>
                ))}
            </ol>

            {composing ? (
                <p className="hand text-muted-foreground text-lg">
                    Thinking it through again…
                </p>
            ) : asking ? (
                <form
                    className="flex flex-col gap-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        const asked = instruction.trim();
                        if (!asked) return;
                        onRevise(asked);
                        setInstruction("");
                        setAsking(false);
                    }}
                >
                    <textarea
                        value={instruction}
                        autoFocus
                        rows={2}
                        maxLength={300}
                        aria-label="What should be different"
                        placeholder="Gentler at the end. And she doesn't go to the hospital."
                        onChange={(event) => setInstruction(event.target.value)}
                        className="sketch-line bg-card w-full rounded-2xl px-4 py-3 font-display outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <div className="flex items-center gap-4">
                        <button
                            type="submit"
                            disabled={!instruction.trim()}
                            className={QUIET}
                        >
                            Change it
                        </button>
                        <button
                            type="button"
                            onClick={() => setAsking(false)}
                            className={NOTE_LINK}
                        >
                            Leave it
                        </button>
                    </div>
                </form>
            ) : (
                <button
                    type="button"
                    onClick={() => setAsking(true)}
                    className={`${NOTE_LINK} self-start`}
                >
                    Something not right? Tell us what to change
                </button>
            )}
        </div>
    );
}

/**
 * The Intake, as a list that is read rather than a form that is filled. Each
 * line is a fact with a way to change it; changing one redraws the plan for
 * nothing, because `story.blueprint` calls no model (17.6).
 */
function AnswerList({
    questions,
    answers,
    labels,
    onAnswer,
    onClear,
}: {
    questions: ScenarioDetail["intakeQuestions"];
    answers: Answers;
    labels: Map<string, ScenarioDetail["intakeQuestions"][number]>;
    onAnswer: (key: string, value: string | boolean) => void;
    onClear: (key: string) => void;
}) {
    const [editing, setEditing] = useState<string | null>(null);

    return (
        <ul className="flex flex-col gap-3">
            {questions.map((question) => {
                const value = answers[question.key];
                const open = editing === question.key;

                if (open) {
                    const field = labels.get(question.key) ?? question;
                    return (
                        <li key={question.key}>
                            <AnswerField
                                question={field}
                                value={value}
                                onAnswer={(next) => {
                                    onAnswer(question.key, next);
                                    setEditing(null);
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => setEditing(null)}
                                className={`${NOTE_LINK} mt-2`}
                            >
                                Leave it
                            </button>
                        </li>
                    );
                }

                return (
                    <li
                        key={question.key}
                        className="flex flex-wrap items-baseline justify-between gap-x-4"
                    >
                        <span>
                            <span className="text-muted-foreground text-sm">
                                {question.label}{" "}
                            </span>
                            <span className="font-semibold">
                                {value === undefined ? "—" : answerLabel(value)}
                            </span>
                        </span>
                        <span className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => setEditing(question.key)}
                                className={NOTE_LINK}
                            >
                                Change
                            </button>
                            {value !== undefined && !question.required ? (
                                <button
                                    type="button"
                                    onClick={() => onClear(question.key)}
                                    className={NOTE_LINK}
                                >
                                    Leave out
                                </button>
                            ) : null}
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}

function Row({
    term,
    action,
    children,
}: {
    term: string;
    action?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:gap-6">
            <dt className="text-muted-foreground w-32 shrink-0 text-sm font-semibold uppercase tracking-wide">
                {term}
            </dt>
            <dd className="min-w-0 flex-1">{children}</dd>
            {action ? (
                <div className="shrink-0 self-start">{action}</div>
            ) : null}
        </div>
    );
}

function answerLabel(value: string | boolean): string {
    if (typeof value === "boolean") return value ? "Yes" : "Not yet";
    return value;
}

/**
 * One question, answered in place. A pick commits on tap; typed answers need
 * a confirm, because there is no way to know they have finished typing.
 */
function AnswerField({
    question,
    value,
    onAnswer,
}: {
    question: ScenarioDetail["intakeQuestions"][number];
    value: string | boolean | undefined;
    onAnswer: (value: string | boolean) => void;
}) {
    const [typed, setTyped] = useState(typeof value === "string" ? value : "");

    if (question.type === "select") {
        return (
            <fieldset className="flex flex-col gap-3">
                <legend className="font-display text-lg">
                    {question.label}
                </legend>
                <div className="flex flex-wrap gap-3">
                    {(question.options ?? []).map((option) => (
                        <button
                            key={option}
                            type="button"
                            onClick={() => onAnswer(option)}
                            aria-pressed={value === option}
                            className={`sketch-btn bg-card px-4 py-2 outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${
                                value === option ? "bg-coral-soft" : ""
                            }`}
                        >
                            {option}
                        </button>
                    ))}
                </div>
            </fieldset>
        );
    }

    if (question.type === "boolean") {
        return (
            <fieldset className="flex flex-col gap-3">
                <legend className="font-display text-lg">
                    {question.label}
                </legend>
                <div className="flex gap-3">
                    {([true, false] as const).map((option) => (
                        <button
                            key={String(option)}
                            type="button"
                            onClick={() => onAnswer(option)}
                            aria-pressed={value === option}
                            className={`sketch-btn bg-card px-4 py-2 outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${
                                value === option ? "bg-coral-soft" : ""
                            }`}
                        >
                            {option ? "Yes" : "Not yet"}
                        </button>
                    ))}
                </div>
            </fieldset>
        );
    }

    return (
        <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
                event.preventDefault();
                if (typed.trim()) onAnswer(typed);
            }}
        >
            <label className="font-display text-lg">
                {question.label}
                <input
                    type={question.type === "date" ? "date" : "text"}
                    value={typed}
                    autoFocus
                    enterKeyHint="done"
                    onChange={(event) => setTyped(event.target.value)}
                    className="sketch-line bg-card mt-2 w-full rounded-2xl px-4 py-3 font-display text-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                />
            </label>
            <button
                type="submit"
                disabled={!typed.trim()}
                className={`${QUIET} self-start`}
            >
                Keep it
            </button>
        </form>
    );
}

function SafetyNotice({
    safety,
}: {
    safety: NonNullable<BlueprintView["safety"]>;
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
 * The Lexicon, edited in place (E18.1). Each term is a pair: what the story
 * would say, and what this family says. Six at most. Every save is checked
 * before it lands in a book (18.8), which is why a rejected word comes back
 * as a message rather than silently.
 */
function LexiconEditor({
    childName,
    lexicon,
    busy,
    onSave,
}: {
    childName: string;
    lexicon: Array<{ canonical: string; family: string }>;
    busy: boolean;
    onSave: (lexicon: Array<{ canonical: string; family: string }>) => void;
}) {
    const [adding, setAdding] = useState(false);
    const [canonical, setCanonical] = useState("");
    const [family, setFamily] = useState("");
    const full = lexicon.length >= LEXICON_MAX_TERMS;

    return (
        <div className="flex flex-col gap-3">
            {lexicon.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                    The words your family actually uses — the real name of the
                    comfort object, what {childName} calls you, your word for
                    the feeling. The story will use them.
                </p>
            ) : (
                <ul className="flex flex-wrap gap-2">
                    {lexicon.map((term) => (
                        <li
                            key={term.canonical}
                            className="sketch-line bg-card flex items-center gap-2 rounded-full px-3 py-1 text-sm"
                        >
                            <span className="text-muted-foreground">
                                {term.canonical} →
                            </span>
                            <span className="font-semibold">{term.family}</span>
                            <button
                                type="button"
                                disabled={busy}
                                aria-label={`Stop using ${term.family}`}
                                onClick={() =>
                                    onSave(
                                        lexicon.filter(
                                            (item) =>
                                                item.canonical !==
                                                term.canonical,
                                        ),
                                    )
                                }
                                className="text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"
                            >
                                ×
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            {adding ? (
                <form
                    className="flex flex-wrap items-end gap-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        const next = {
                            canonical: canonical.trim(),
                            family: family.trim(),
                        };
                        if (!next.canonical || !next.family) return;
                        onSave([
                            ...lexicon.filter(
                                (item) =>
                                    item.canonical.toLowerCase() !==
                                    next.canonical.toLowerCase(),
                            ),
                            next,
                        ]);
                        setCanonical("");
                        setFamily("");
                        setAdding(false);
                    }}
                >
                    <label className="flex flex-col gap-1 text-sm">
                        Where we&rsquo;d say
                        <input
                            value={canonical}
                            autoFocus
                            maxLength={60}
                            placeholder="Dad"
                            onChange={(event) =>
                                setCanonical(event.target.value)
                            }
                            className="sketch-line bg-card rounded-xl px-3 py-2 font-display outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                        {childName} says
                        <input
                            value={family}
                            maxLength={60}
                            placeholder="Baba"
                            onChange={(event) => setFamily(event.target.value)}
                            className="sketch-line bg-card rounded-xl px-3 py-2 font-display outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        />
                    </label>
                    <button
                        type="submit"
                        disabled={busy || !canonical.trim() || !family.trim()}
                        className={QUIET}
                    >
                        {busy ? "Keeping…" : "Keep it"}
                    </button>
                    <button
                        type="button"
                        onClick={() => setAdding(false)}
                        className={NOTE_LINK}
                    >
                        Leave it
                    </button>
                </form>
            ) : full ? (
                <p className="text-muted-foreground text-sm">
                    Six is the most a story can carry.
                </p>
            ) : (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => setAdding(true)}
                    className={`${NOTE_LINK} self-start disabled:opacity-50`}
                >
                    Add a family word
                </button>
            )}
        </div>
    );
}
