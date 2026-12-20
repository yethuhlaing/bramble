"use client";

import { NARRATION_VOICES } from "@bramble/ai/voices";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { SquiggleWord } from "@/components/chrome/page";
import type { HomeChild } from "@/types/home";
import type { FilmChoices } from "@/types/films";
import type {
    BlueprintView,
    BriefNote,
    ComposedArc,
    StoryBrief,
    TemplateOpening,
} from "@/types/stories";
import { useTRPC } from "@/utils/trpc";

import { FilmChoiceRows } from "./film-choices";
import {
    BackLink,
    NOTE_LINK,
    PRIMARY,
    QUIET,
    Row,
    SHELL,
    SHELL_WIDE,
} from "./furniture";
import { PipAtWork, PlanSketch } from "./plan-sketch";
import { SettingsStrip } from "./settings-strip";

/**
 * The Blueprint (E17.5, 17.6; ADR 0009): what we understood, before anything
 * is made — and the one screen a Story is configured on.
 *
 * Two doors open onto it. A Guardian who talked arrives with a plan an agent
 * wrote from their own words; a Guardian who filled in a template arrives
 * with a plan written from what they filled in. Both land here, and both
 * leave from the same button — there is no longer a second kind of Story
 * underneath, only a second way of reaching one.
 *
 * Everything on it is changeable and nothing costs a Credit: what we
 * understood, who is in it, the family's words and the plan itself.
 * `story.blueprint` is a query with no model behind it, so correcting a note
 * redraws the plan for free. Only "Ask for a change" goes back to the agent,
 * and only "Make the story" spends anything.
 *
 * The Lexicon (E18.1) is captured here, inline, and nowhere on first run
 * (ADR 0008): a Guardian reading "Using: your words" is the moment they
 * think of one.
 *
 * **Two columns on a wide screen.** The plan — what it is, what it is
 * about, who is in it, the arc — is read; the choices — how it looks, who
 * reads it, the family's words — are set. They are different kinds of
 * thing, so on a large screen they sit side by side, the plan on the left
 * and the choices on the right, and the one loud button is pinned to the
 * foot. It used to be one long column, and on a Film the choices alone ran
 * past a screen: a Guardian scrolled through every pill to find out whether
 * there was anything left to do. On a phone the two stack, plan first, and
 * the button stays pinned.
 *
 * **Book or Film is chosen here** (ADR 0013, amended), and only here: a
 * two-way control at the head of the choices, Book by default. Choosing
 * Film adds the Voice picker and the Ambience switch, shows every Story
 * Setting open as an explicit choice, and says plainly that nothing can be
 * changed after. Switching back and forth is free and loses nothing: the
 * Brief, the Arc and the transcript are the thread's. "Make the film" is
 * the confirmation: the flow forks the thread (`film.start`), hands the
 * choices on screen to `film.confirmSettings`, and then to `film.generate`,
 * which refuses a thread that has none. The summary and the notes are read
 * back rather than edited on a Film, because the fork reads the Brief from
 * the thread: the way to correct one is the conversation.
 */

const LEXICON_MAX_TERMS = 6;

export function BlueprintStep({
    form,
    formFixed,
    onFormChange,
    childId,
    child,
    brief,
    arc,
    templateId,
    safety,
    composing,
    working,
    onBriefChange,
    onBack,
    onStartOver,
    onRevise,
    onMake,
}: {
    /** What it will be made as. Chosen here. */
    form: "book" | "film";
    /** The thread already holds a Film Story, so the choice is made. */
    formFixed: boolean;
    onFormChange: (form: "book" | "film") => void;
    childId: string;
    child: HomeChild;
    /** What we understood. Correctable here, line by line. */
    brief: StoryBrief;
    /** The plan, once the agent has written one. Null while it is thinking. */
    arc: ComposedArc | null;
    templateId: string | null;
    /** The Template's notice, when this began from a gentle one. */
    safety?: TemplateOpening["safety"] | null;
    /** The agent is writing or rewriting the plan right now. */
    composing: boolean;
    working: boolean;
    onBriefChange: (brief: StoryBrief) => void;
    onBack: () => void;
    /** Back to the conversation, keeping what was said. */
    onStartOver: () => void;
    /** Hands a Guardian's correction back to the agent. */
    onRevise: (instruction: string) => void;
    /**
     * Makes it. A Film carries the choices on screen, which the flow
     * records before it generates (ADR 0013); a Book carries nothing, its
     * Brief being already in hand.
     */
    onMake: (choices: FilmChoices | null) => void;
}) {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const film = form === "film";

    /**
     * Re-rendering costs nothing, so it happens on every correction. It needs
     * an Arc to render, so it waits for the agent's first pass — after which
     * changing a note redraws the same plan against the new Brief without
     * asking the agent anything. One query for both Forms: a Film's plan is
     * the same plan, and its choices sit beside it.
     */
    const query = useQuery(
        trpc.story.blueprint.queryOptions(
            {
                childId,
                kind: "short",
                brief,
                arc: arc ?? { title: "", beats: [] },
                templateId,
            },
            { enabled: arc !== null },
        ),
    );
    const blueprint: BlueprintView | null = query.data?.blueprint ?? null;
    const blueprintKey = trpc.story.blueprint.queryKey();

    /**
     * The Film's choices as tapped here, over the preselection — the plan's
     * settings, the first committed Voice, Ambience on — so a tired Guardian
     * has nothing to do here unless something is wrong. What is on screen is
     * what "Make the film" records and makes.
     */
    const [picked, setPicked] = useState<FilmChoices | null>(null);
    const choices: FilmChoices | null =
        picked ??
        (blueprint
            ? {
                  settings: blueprint.settings,
                  voice: NARRATION_VOICES[0]!.id,
                  ambience: true,
              }
            : null);

    /**
     * A new family word is a new Profile Version (ADR 0002, 0007), and the
     * Blueprint is rendered from the current one, so re-reading the plan is
     * the whole update.
     */
    const saveLexicon = useMutation(
        trpc.child.update.mutationOptions({
            onSuccess: () =>
                queryClient.invalidateQueries({ queryKey: blueprintKey }),
            onError: (error) => toast.error(error.message),
        }),
    );

    /* --------------------------------------------------- drawing the plan */

    if (!blueprint) {
        return (
            <main className={SHELL}>
                <BackLink onBack={onBack} label="The conversation" />
                <header className="flex items-start gap-4">
                    <PipAtWork className="size-14 shrink-0 motion-safe:animate-bounce motion-safe:[animation-duration:2.4s]" />
                    <div>
                        <p className="eyebrow text-coral">One moment</p>
                        <h1 className="mt-2 text-3xl">
                            {query.error
                                ? "That plan would not hold together"
                                : "Drawing up the plan…"}
                        </h1>
                        <p className="mt-2 max-w-prose text-muted-foreground">
                            {query.error
                                ? query.error.message
                                : `Working out the shape of ${child.name}'s ${film ? "film" : "story"}. Nothing is made yet, and you will read all of it before anything is.`}
                        </p>
                    </div>
                </header>

                {query.error ? (
                    <button
                        type="button"
                        onClick={onStartOver}
                        className={`${PRIMARY} self-start`}
                    >
                        Tell us a bit more
                    </button>
                ) : (
                    <PlanSketch />
                )}
            </main>
        );
    }

    return (
        <main className={SHELL_WIDE}>
            <BackLink onBack={onBack} label="The conversation" />
            <header>
                <p className="eyebrow text-coral">Before we make it</p>
                <h1 className="mt-1 text-3xl">
                    Here&rsquo;s the <SquiggleWord>plan</SquiggleWord> for{" "}
                    {child.name}
                </h1>
                <p className="mt-2 text-muted-foreground">
                    {film
                        ? "Read it through; nothing is made until you say so."
                        : "Change anything that is not right; nothing is made until you say so."}
                </p>
            </header>

            {safety ? <SafetyNotice safety={safety} /> : null}

            {/* The plan on the left, the choices on the right; one column
                on anything narrower than a laptop. Each panel is a
                container, so its rows lay themselves out by its own
                width (see `Row`). */}
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
                <dl className="sketch-panel divide-rule @container flex flex-col divide-y divide-dashed">
                    <Row
                        term={film ? "The film" : "The story"}
                        action={
                            <button
                                type="button"
                                onClick={onStartOver}
                                className={NOTE_LINK}
                            >
                                Change
                            </button>
                        }
                    >
                        <span className="font-display text-xl">
                            {blueprint.title}
                        </span>
                        <span className="text-muted-foreground block text-sm">
                            {blueprint.template
                                ? `Started from the ${blueprint.template.title} template`
                                : "Written from what you told us"}
                        </span>
                    </Row>

                    <Row term="What it's about">
                        {film ? (
                            <span className="block">{blueprint.summary}</span>
                        ) : (
                            <BriefSummary
                                summary={brief.summary}
                                onChange={(summary) =>
                                    onBriefChange({ ...brief, summary })
                                }
                            />
                        )}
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

                    {film && blueprint.notes.length > 0 ? (
                        <Row term="What you told us">
                            <ReadNotes notes={blueprint.notes} />
                        </Row>
                    ) : null}
                    {!film && brief.notes && brief.notes.length > 0 ? (
                        <Row term="What you told us">
                            <NoteList
                                notes={brief.notes}
                                onChange={(notes) =>
                                    onBriefChange({ ...brief, notes })
                                }
                            />
                        </Row>
                    ) : null}
                </dl>

                <dl
                    aria-label={
                        film ? "How the film is made" : "How the story is made"
                    }
                    className="sketch-panel divide-rule @container flex flex-col divide-y divide-dashed"
                >
                    <Row term="Make it a">
                        <FormChoice
                            form={form}
                            fixed={formFixed}
                            onChange={onFormChange}
                        />
                    </Row>

                    {film ? (
                        choices ? (
                            <FilmChoiceRows
                                choices={choices}
                                voices={NARRATION_VOICES}
                                onChange={setPicked}
                            />
                        ) : null
                    ) : (
                        <Row term="How it looks">
                            <SettingsStrip
                                settings={brief.settings}
                                onChange={(settings) =>
                                    onBriefChange({ ...brief, settings })
                                }
                            />
                        </Row>
                    )}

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
            </div>

            {/* The one loud button, pinned to the foot so it is in reach
                from anywhere on the plan. The negative inset lets its
                backdrop run to the edges of the column. */}
            <div className="sticky bottom-0 z-10 -mx-5 mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 bg-gradient-to-t from-background via-background to-transparent px-5 pt-8 pb-5 sm:-mx-8 sm:px-8">
                <button
                    type="button"
                    onClick={() => onMake(film ? choices : null)}
                    disabled={working || composing || (film && !choices)}
                    className={PRIMARY}
                >
                    {film
                        ? working
                            ? "Off to the film desk…"
                            : "Make the film"
                        : working
                          ? "Off to the drawing desk…"
                          : "Make the story"}
                </button>
                {film ? (
                    <span className="text-muted-foreground max-w-prose text-sm">
                        It is made from this plan and these choices exactly as
                        they stand, and cannot be changed after.
                    </span>
                ) : null}
            </div>
        </main>
    );
}

/**
 * Book or Film: the one choice point (ADR 0013, amended). Two pills, Book
 * pressed by default. Fixed once the thread holds a Film Story, because the
 * fork is the irreversible step and a thread makes one thing.
 */
function FormChoice({
    form,
    fixed,
    onChange,
}: {
    form: "book" | "film";
    fixed: boolean;
    onChange: (form: "book" | "film") => void;
}) {
    const options = [
        { value: "book", label: "Book", note: "read together, page by page" },
        { value: "film", label: "Film", note: "read aloud over its pictures" },
    ] as const;
    return (
        <fieldset className="flex flex-col gap-1.5">
            <legend className="sr-only">Book or film</legend>
            <div
                role="radiogroup"
                aria-label="Book or film"
                className="flex flex-wrap gap-2"
            >
                {options.map((option) => {
                    const selected = form === option.value;
                    return (
                        <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={fixed && !selected}
                            onClick={() => onChange(option.value)}
                            className={`rounded-full border-2 px-4 py-1 text-sm font-semibold transition duration-fast ease-gentle disabled:opacity-40 ${
                                selected
                                    ? "border-ink bg-primary text-primary-foreground"
                                    : "border-ink/20 bg-card hover:border-ink/50"
                            }`}
                        >
                            {option.label}
                        </button>
                    );
                })}
            </div>
            <p className="text-muted-foreground text-sm">
                {fixed
                    ? "This telling is already a film."
                    : options.find((option) => option.value === form)?.note}
            </p>
        </fieldset>
    );
}

/**
 * What the story is about, in one line, editable in place.
 *
 * It commits on blur rather than on every keystroke: the Blueprint re-renders
 * from the Brief, and redrawing the whole plan letter by letter would make
 * the screen flicker under the Guardian's hands.
 */
function BriefSummary({
    summary,
    onChange,
}: {
    summary: string;
    onChange: (summary: string) => void;
}) {
    const [draft, setDraft] = useState(summary);
    const [editing, setEditing] = useState(false);

    if (!editing) {
        return (
            <button
                type="button"
                onClick={() => {
                    setDraft(summary);
                    setEditing(true);
                }}
                className="text-left"
            >
                <span className="block">{summary}</span>
                <span className={`${NOTE_LINK} mt-1 inline-block text-sm`}>
                    Change
                </span>
            </button>
        );
    }

    const commit = () => {
        const next = draft.trim();
        setEditing(false);
        if (next.length >= 3 && next !== summary) onChange(next);
    };

    return (
        <textarea
            value={draft}
            autoFocus
            rows={3}
            maxLength={300}
            aria-label="What this story is about"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            className="sketch-line bg-card w-full rounded-2xl px-4 py-3 font-display outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        />
    );
}

/**
 * The facts the conversation gathered, each correctable, each removable.
 *
 * There is no fixed set of them and no required ones (ADR 0009): the agent
 * labelled whatever it learned, so this is a list a Guardian edits rather
 * than a form they complete. Removing one is as valid as changing it — a
 * note that is wrong and cannot be fixed should be able to simply go.
 */
function NoteList({
    notes,
    onChange,
}: {
    notes: BriefNote[];
    onChange: (notes: BriefNote[]) => void;
}) {
    return (
        <ul className="flex flex-col gap-3">
            {notes.map((note, index) => (
                <li
                    key={`${note.label}-${index}`}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
                >
                    <span className="text-muted-foreground text-sm font-semibold">
                        {note.label}
                    </span>
                    <input
                        type="text"
                        value={note.value}
                        maxLength={300}
                        aria-label={note.label}
                        onChange={(event) =>
                            onChange(
                                notes.map((item, at) =>
                                    at === index
                                        ? { ...item, value: event.target.value }
                                        : item,
                                ),
                            )
                        }
                        className="sketch-line bg-card min-w-0 flex-1 rounded-xl px-3 py-1.5 font-display outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <button
                        type="button"
                        aria-label={`Remove ${note.label}`}
                        onClick={() =>
                            onChange(notes.filter((_, at) => at !== index))
                        }
                        className={NOTE_LINK}
                    >
                        Remove
                    </button>
                </li>
            ))}
        </ul>
    );
}

/** The Conversation's facts as a Film reads them back: no editing here. */
function ReadNotes({ notes }: { notes: BriefNote[] }) {
    return (
        <ul className="flex flex-col gap-1.5">
            {notes.map((note, index) => (
                <li
                    key={`${note.label}-${index}`}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5"
                >
                    <span className="text-muted-foreground text-sm font-semibold">
                        {note.label}
                    </span>
                    <span>{note.value}</span>
                </li>
            ))}
        </ul>
    );
}

/**
 * The arc, and the one place a Guardian can talk back to the plan.
 *
 * A composed plan says so, because "a model wrote this for my child" and
 * "this is the standard shape" are different promises and the Guardian is
 * entitled to know which they are reading. Asking for a change goes back to
 * the agent — the only thing on this screen that does — and rewrites the
 * whole plan with that change applied.
 */
function Arc({
    childName,
    arc,
    composed,
    composing,
    onRevise,
}: {
    childName: string;
    arc: BlueprintView["arc"];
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
                    : "The plain shape, while we have trouble reaching the planner."}
            </p>

            <ol
                className={`flex flex-col gap-2 transition duration-base ease-gentle ${
                    composing ? "opacity-50" : ""
                }`}
            >
                {arc.map((step, index) => (
                    <li key={step.beatId} className="flex gap-3">
                        <span className="w-5 shrink-0 text-right text-sm font-bold text-coral">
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
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    {[0, 1, 2].map((dot) => (
                        <span
                            key={dot}
                            aria-hidden
                            className="ink-dot size-1.5 rounded-full bg-coral"
                            style={{ animationDelay: `${dot * 160}ms` }}
                        />
                    ))}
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

function SafetyNotice({
    safety,
}: {
    safety: NonNullable<TemplateOpening["safety"]>;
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
