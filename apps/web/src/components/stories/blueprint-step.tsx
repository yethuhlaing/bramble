"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { SquiggleWord } from "@/components/chrome/page";
import type { HomeChild } from "@/fixtures/home";
import {
    fixtureBlueprint,
    type BlueprintView,
    type ScenarioDetail,
    type StoryMappingInput,
} from "@/fixtures/stories";
import { useTRPC } from "@/utils/trpc";

import { BackLink, NOTE_LINK, PRIMARY, QUIET, SHELL } from "./furniture";

/**
 * The Blueprint (E17.5, 17.6): what we understood, before anything is made.
 *
 * The Scenario and how it was reached, who is in it, the arc in the fixed
 * words of the pinned Skeleton, what the story is doing, and the family
 * words it will use. Every line has a way to change it, and every change
 * re-renders the plan for free — `story.blueprint` is a query with no model
 * behind it — so nothing here spends a Credit. "Make the story" is the one
 * moment that does.
 *
 * The Lexicon (E18.1) is captured here, inline, and nowhere on first run
 * (ADR 0008): a Guardian reading "Using: your words" is the moment they
 * think of one.
 */

const LEXICON_MAX_TERMS = 6;

export function BlueprintStep({
    childId,
    child,
    detail,
    answers,
    mapping,
    isFixture,
    working,
    onBack,
    onChangeScenario,
    onChangeAnswer,
    onMake,
}: {
    childId: string;
    child: HomeChild;
    detail: ScenarioDetail;
    answers: Record<string, string | boolean>;
    mapping: StoryMappingInput | null;
    isFixture: boolean;
    working: boolean;
    onBack: () => void;
    onChangeScenario: () => void;
    onChangeAnswer: (key: string) => void;
    onMake: () => void;
}) {
    const trpc = useTRPC();
    const queryClient = useQueryClient();

    const queryOptions = trpc.story.blueprint.queryOptions(
        {
            childId,
            scenarioId: detail.id,
            kind: "short",
            intakeAnswers: answers,
            mapping: mapping ?? undefined,
        },
        { enabled: !isFixture },
    );
    const query = useQuery(queryOptions);
    const view: BlueprintView | null = isFixture
        ? fixtureBlueprint(detail, child, answers, mapping)
        : (query.data ?? null);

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
                : "matched from what you wrote"
            : "picked from the shelf";

    return (
        <main className={SHELL}>
            <header>
                <p className="hand text-coral text-xl">Before we make it —</p>
                <h1 className="mt-1 text-3xl">
                    Here&rsquo;s the <SquiggleWord>plan</SquiggleWord> for{" "}
                    {child.name}
                </h1>
                <p className="mt-2 text-muted-foreground">
                    What we understood. Change anything that is not right;
                    nothing is made until you say so.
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
                    <ol className="flex flex-col gap-2">
                        {blueprint.arc.map((step, index) => (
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
                </Row>

                <Row term="What it's doing">{blueprint.doing}</Row>

                {blueprint.answers.length > 0 ? (
                    <Row term="What you told us">
                        <ul className="flex flex-col gap-2">
                            {blueprint.answers.map((answer) => (
                                <li
                                    key={answer.key}
                                    className="flex flex-wrap items-baseline justify-between gap-x-4"
                                >
                                    <span>
                                        <span className="text-muted-foreground text-sm">
                                            {answer.label}{" "}
                                        </span>
                                        <span className="font-semibold">
                                            {answerLabel(answer.value)}
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            onChangeAnswer(answer.key)
                                        }
                                        className={NOTE_LINK}
                                    >
                                        Change
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </Row>
                ) : null}

                <Row term="Your words">
                    <LexiconEditor
                        childName={child.name}
                        lexicon={blueprint.lexicon}
                        busy={saveLexicon.isPending || isFixture}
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
                    disabled={working || isFixture}
                    className={PRIMARY}
                >
                    {working ? "Off to the drawing desk…" : "Make the story"}
                </button>
                <BackLink onBack={onBack} />
            </div>
        </main>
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
