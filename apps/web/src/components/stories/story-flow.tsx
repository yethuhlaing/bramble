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
import { ScenarioCover } from "@bramble/ui/components/brand/scenario-cover";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { SquiggleWord } from "@/components/chrome/page";
import type { HomeChild } from "@/fixtures/home";
import {
    fixtureScenarioDetail,
    type GalleryScenario,
    type ScenarioDetail,
} from "@/fixtures/stories";
import { useTRPC } from "@/utils/trpc";

/**
 * Making a story, as a conversation rather than a form (W5).
 *
 * Three moments live here — who it is for, which Scenario, and the Intake —
 * and each is one screen with one decision on it. The semantics belong to S3
 * and S4: this calls `scenario.get` for the authored questions, validates
 * nothing itself, and hands the answers to `story.start`. The Story's own
 * URL takes over from there (`/stories/[storyId]`), because generation
 * outlives this page.
 *
 * ADR 0004: the kind is always the Short Skeleton here. The full Book is a
 * purchase moment (W7), not a radio button in the middle of Intake.
 */

export type StoryFlowProps = {
    children: HomeChild[];
    scenarios: GalleryScenario[];
    /** True when the Scenarios above are made up, so the screen can say so. */
    isFixture: boolean;
};

type Answers = Record<string, string | boolean>;

export default function StoryFlow({
    children,
    scenarios,
    isFixture,
}: StoryFlowProps) {
    const router = useRouter();
    const trpc = useTRPC();

    // One Child needs no choosing: the flow starts at the gallery instead.
    const [childId, setChildId] = useState<string | null>(
        children.length === 1 ? (children[0]?.id ?? null) : null,
    );
    const [slug, setSlug] = useState<string | null>(null);
    const [answers, setAnswers] = useState<Answers>({});
    const [questionIndex, setQuestionIndex] = useState(0);

    const scenarioQuery = useQuery(
        trpc.scenario.get.queryOptions(
            { slug: slug ?? "" },
            { enabled: !isFixture && slug !== null },
        ),
    );

    const detail: ScenarioDetail | null = isFixture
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

    /**
     * The Character Sheet is the Hero's likeness, and every Page is drawn
     * from it — so a Story cannot be started without one, and `story.start`
     * refuses outright. It is minted once per Profile Version and this call
     * returns the existing row when there is one, so the cost is paid on the
     * first Story after a Profile is written or edited, and never again.
     */
    const ensureSheet = useMutation(
        trpc.characterSheet.generate.mutationOptions({
            onError: (error) => toast.error(error.message),
        }),
    );
    const start = useMutation(
        trpc.story.start.mutationOptions({
            onError: (error) => toast.error(error.message),
        }),
    );
    const generate = useMutation(
        trpc.story.generate.mutationOptions({
            onError: (error) => toast.error(error.message),
        }),
    );
    const working =
        ensureSheet.isPending || start.isPending || generate.isPending;

    async function begin(finalAnswers: Answers) {
        if (!childId || !detail) return;
        await ensureSheet.mutateAsync({ childId });
        const story = await start.mutateAsync({
            childId,
            scenarioId: detail.id,
            kind: "short",
            intakeAnswers: finalAnswers,
        });
        await generate.mutateAsync({ childId, storyId: story.id });
        router.push(`/stories/${story.id}?child=${childId}`);
    }

    /**
     * `mutateAsync` rejects as well as calling `onError`, and the Intake
     * screens call this from an event handler — an unhandled rejection would
     * surface as a console error on top of the toast the Guardian already saw.
     */
    const beginSafely = (finalAnswers: Answers) => {
        begin(finalAnswers).catch(() => {});
    };

    if (children.length === 0) {
        return <NoChildYet />;
    }

    if (!childId) {
        return <ChildStep options={children} onPick={setChildId} />;
    }

    const child = children.find((item) => item.id === childId) ?? children[0];

    if (!slug) {
        return (
            <ScenarioStep
                childName={child?.name ?? ""}
                ageBand={child?.ageBand}
                scenarios={scenarios}
                isFixture={isFixture}
                onBack={
                    children.length > 1 ? () => setChildId(null) : undefined
                }
                onPick={(picked) => {
                    setSlug(picked);
                    setAnswers({});
                    setQuestionIndex(0);
                }}
            />
        );
    }

    if (!detail) {
        return <LoadingScenario onBack={() => setSlug(null)} />;
    }

    const advance = (next: Answers) => {
        setAnswers(next);
        if (questionIndex + 1 < detail.intakeQuestions.length) {
            setQuestionIndex(questionIndex + 1);
        } else {
            beginSafely(next);
        }
    };

    return (
        <IntakeStep
            scenario={detail}
            index={questionIndex}
            answers={answers}
            working={working}
            onBack={() => {
                if (questionIndex === 0) {
                    setSlug(null);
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
        />
    );
}

/* --------------------------------------------------------------- the frame */

const SHELL =
    "relative mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-5 pt-8 pb-32 sm:px-8";

/* A choice is paper laid on the page: the panel's soft lift, rising a touch
   under the hand instead of the old drawn drop-shadow. */
const TILE =
    "group block w-full cursor-pointer sketch-panel text-left outline-hidden " +
    "transition duration-base ease-gentle hover:-translate-y-1 " +
    "hover:shadow-[0_12px_32px_-16px_color-mix(in_oklab,var(--ink)_28%,transparent)] " +
    "active:translate-y-0 " +
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 " +
    "focus-visible:ring-offset-background";

/* The one loud action on a screen: the orange crayon, solid. */
const PRIMARY =
    "sketch-btn sketch-btn-solid px-7 py-3.5 text-base outline-hidden " +
    "disabled:pointer-events-none disabled:opacity-60 " +
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/** The way back, bottom-left and thumb-reachable on a phone — a pencil
 *  note in the margin, not a button. */
function BackLink({ onBack }: { onBack?: () => void }) {
    if (!onBack) {
        return (
            <Link
                href="/home"
                className="hand underline underline-offset-4 decoration-ink/25"
            >
                Back to the Home
            </Link>
        );
    }
    return (
        <button
            type="button"
            onClick={onBack}
            className="hand self-start cursor-pointer underline underline-offset-4 decoration-ink/25"
        >
            Back
        </button>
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

function ScenarioStep({
    childName,
    ageBand,
    scenarios,
    isFixture,
    onBack,
    onPick,
}: {
    childName: string;
    ageBand?: string;
    scenarios: GalleryScenario[];
    isFixture: boolean;
    onBack?: () => void;
    onPick: (slug: string) => void;
}) {
    // A Scenario authored for other Age Bands is not for this Child, so it is
    // not on the shelf at all — filtering beats explaining.
    const shelf = ageBand
        ? scenarios.filter((item) => item.ageBands.includes(ageBand))
        : scenarios;
    const visible = shelf.length > 0 ? shelf : scenarios;

    return (
        <main className={SHELL}>
            <header>
                <p className="hand text-coral text-xl">
                    Picking tonight&rsquo;s adventure —
                </p>
                <h1 className="mt-1 text-3xl">
                    What is {childName} facing this week?
                </h1>
                <p className="mt-1 text-muted-foreground">
                    Pick the cover that sounds closest.
                    {isFixture ? " (Showing example covers.)" : ""}
                </p>
            </header>

            {visible.length === 0 ? (
                <p className="text-muted-foreground">
                    The shelf is still being painted. Come back soon.
                </p>
            ) : (
                <ul className="grid gap-5 sm:grid-cols-2">
                    {visible.map((item) => (
                        <li key={item.id}>
                            <button
                                type="button"
                                onClick={() => onPick(item.slug)}
                                className={`${TILE} overflow-hidden`}
                            >
                                <ScenarioCover
                                    category={item.category}
                                    aria-hidden
                                    role={undefined}
                                    aria-label={undefined}
                                    className="h-auto w-full border-b border-rule"
                                />
                                <span className="flex flex-col gap-1 px-5 py-4">
                                    <span className="font-display text-xl leading-tight">
                                        {item.title}
                                    </span>
                                    <span className="text-sm text-muted-foreground">
                                        {item.blurb}
                                    </span>
                                    {item.sensitive ? (
                                        <span className="sketch-line bg-sun-soft text-ink mt-1 w-fit rounded-full px-3 py-0.5 text-xs font-semibold">
                                            Gentle topic
                                        </span>
                                    ) : null}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <BackLink onBack={onBack} />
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
    index,
    answers,
    working,
    onBack,
    onAnswer,
    onSkip,
}: {
    scenario: ScenarioDetail;
    index: number;
    answers: Answers;
    working: boolean;
    onBack: () => void;
    onAnswer: (key: string, value: string | boolean) => void;
    onSkip: (key: string) => void;
}) {
    const questions = scenario.intakeQuestions;
    const question = questions[index];

    if (working || !question) {
        return (
            <main className={`${SHELL} justify-center text-center`}>
                <p className="hand text-coral text-xl">
                    Pip is sharpening the pencils —
                </p>
                <h1 className="text-3xl">Off to the drawing desk…</h1>
            </main>
        );
    }

    return (
        <main className={SHELL}>
            <Stepper total={questions.length} index={index} />

            {/*
                The Medical Disclaimer travels with the Intake, not just the
                cover: a Guardian who tapped through the gallery quickly must
                still meet it before answering anything (S14).
            */}
            {scenario.safety ? <SafetyNotice safety={scenario.safety} /> : null}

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
                        className="hand cursor-pointer underline underline-offset-4 decoration-ink/25"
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
                {last ? "Make the story" : "Next"}
            </button>
        </form>
    );
}
