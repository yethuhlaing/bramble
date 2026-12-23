"use client";

import { NARRATION_VOICES } from "@bramble/ai/voices";
import type { ShapeId } from "@bramble/story";
import { Button } from "@bramble/ui/components/button";
import { Card } from "@bramble/ui/components/card";
import { Input } from "@bramble/ui/components/input";
import { LabelText } from "@bramble/ui/components/label-text";
import { Tag } from "@bramble/ui/components/tag";
import { Textarea } from "@bramble/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, Film, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { READING_LEVEL_OPTIONS } from "@/components/children/options";
import type { HomeChild } from "@/types/home";
import type { FilmChoices } from "@/types/films";
import type {
    BlueprintView,
    BriefNote,
    ComposedArc,
    StoryBrief,
    StorylineView,
    TemplateOpening,
} from "@/types/stories";
import { useTRPC } from "@/utils/trpc";

import { FilmChoiceRows } from "./film-choices";
import { BackLink, Row, SHELL, SHELL_WIDE } from "./furniture";
import { PlanSketch } from "./plan-sketch";
import { SettingsStrip } from "./settings-strip";
import { StorylineRows } from "./storyline-rows";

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
 * **It is a pane, not a page.** On a wide screen it sits beside the
 * Conversation (see `Workbench`) and on a phone it is the second of two
 * tabs; either way the talking is still there and still live. So every
 * split inside it is keyed on *its own* width (`@…/plan`) rather than the
 * viewport's: the plan — what it is, what it is about, who is in it, the
 * arc — is read, the choices — how long, how it looks, who reads it, the
 * family's words — are set, and they sit side by side only when this pane
 * is wide enough for both. The one loud button is pinned to the foot.
 *
 * **Book or Film is chosen here** (ADR 0013, amended), and only here: two
 * cards across the top, before the plan, Book by default. They were a small
 * two-way pill in the first row of the choices, which on a phone put the
 * largest decision in the product below everything else on the screen.
 * Choosing Film adds the Voice picker and the Ambience switch and says
 * plainly that nothing can be changed after; the Story Settings are shown
 * the same way for both. Switching back and forth is free and loses nothing:
 * the Brief, the Arc and the transcript are the thread's. "Make the film" is
 * the confirmation: the flow forks the thread (`film.start`), hands the
 * choices on screen to `film.confirmSettings`, and then to `film.generate`,
 * which refuses a thread that has none. The summary and the notes are read
 * back rather than edited on a Film, because the fork reads the Brief from
 * the thread: the way to correct one is the conversation.
 */

const LEXICON_MAX_TERMS = 6;

/** The quiet in-row action: a text link in the body colour. */
const NOTE_LINK = "-mx-3.5 h-auto py-0.5 text-ink-2";

export function BlueprintStep({
    form,
    formFixed,
    onFormChange,
    childId,
    child,
    conversationId,
    brief,
    arc,
    storyline,
    templateId,
    safety,
    composing,
    working,
    onBriefChange,
    onStorylineChange,
    onBack,
    onStartOver,
    onRevise,
    onSwitchShape,
    onMake,
}: {
    /** What it will be made as. Chosen here. */
    form: "book" | "film";
    /** The thread already holds a Film Story, so the choice is made. */
    formFixed: boolean;
    onFormChange: (form: "book" | "film") => void;
    childId: string;
    child: HomeChild;
    /** The thread this plan is kept on: the Storyline's lock lives there. */
    conversationId: string | null;
    /** What we understood. Correctable here, line by line. */
    brief: StoryBrief;
    /** The plan, once the agent has written one. Null while it is thinking. */
    arc: ComposedArc | null;
    /** The Storyline written with the plan (SM3). */
    storyline: StorylineView | null;
    templateId: string | null;
    /** The Template's notice, when this began from a gentle one. */
    safety?: TemplateOpening["safety"] | null;
    /** The agent is writing or rewriting the plan right now. */
    composing: boolean;
    working: boolean;
    onBriefChange: (brief: StoryBrief) => void;
    /** The premise or Takeaway was edited and checked (SM5). */
    onStorylineChange: (storyline: StorylineView) => void;
    onBack: () => void;
    /** Back to the conversation, keeping what was said. */
    onStartOver: () => void;
    /** Hands a Guardian's correction back to the agent. */
    onRevise: (instruction: string) => void;
    /** Asks the agent to recompose the plan as another Shape (SM6). */
    onSwitchShape: (shape: ShapeId) => void;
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
                conversationId,
                storyline: storyline
                    ? {
                          shape: storyline.shape,
                          premise: storyline.premise,
                          takeaway: storyline.takeaway,
                      }
                    : undefined,
            },
            { enabled: arc !== null },
        ),
    );
    const blueprint: BlueprintView | null = query.data?.blueprint ?? null;
    /** What the Book costs and what the Guardian has (SM10). */
    const cost = query.data?.cost ?? null;
    /** What the Film costs, in its two parts (SM17). */
    const filmCost = query.data?.filmCost ?? null;
    /** What making it now charges: a Book's price, or a Film's Storyboard. */
    const due = film ? (filmCost?.storyboard ?? null) : cost;
    /** A balance that does not cover it is not offered a confirm that fails. */
    const short = due !== null && due.shortBy > 0;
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
            <div className={SHELL}>
                <div className="lg:hidden">
                    <BackLink onBack={onBack} label="The conversation" />
                </div>
                <header>
                    <LabelText>One moment</LabelText>
                    <h1 className="type-h1 mt-3">
                        {query.error
                            ? "That plan would not hold together"
                            : "Drawing up the plan…"}
                    </h1>
                    <p className="mt-3 max-w-prose text-ink-2">
                        {query.error
                            ? query.error.message
                            : `Working out the shape of ${child.name}'s ${film ? "film" : "story"}. Nothing is made yet, and you will read all of it before anything is.`}
                    </p>
                </header>

                {query.error ? (
                    <Button
                        size="lg"
                        onClick={onStartOver}
                        className="self-start"
                    >
                        Tell us a bit more
                    </Button>
                ) : (
                    <PlanSketch />
                )}
            </div>
        );
    }

    return (
        <div className={SHELL_WIDE}>
            {/* The way back, only where there is one to take: beside the
                Conversation the two are already on screen together. */}
            <div className="lg:hidden">
                <BackLink onBack={onBack} label="The conversation" />
            </div>
            <header>
                <LabelText>Before we make it</LabelText>
                <h1 className="type-h1 mt-3">
                    Here&rsquo;s the plan for {child.name}
                </h1>
                <p className="mt-3 max-w-prose text-ink-2">
                    {film
                        ? "Read it through; nothing is made until you say so."
                        : "Change anything that is not right; nothing is made until you say so."}
                </p>
            </header>

            {safety ? <SafetyNotice safety={safety} /> : null}

            {/* Book or Film: the whole width, before the plan, because it
                is the largest decision on the screen and it used to be a
                small pill in a side column under everything else. */}
            <FormChoice form={form} fixed={formFixed} onChange={onFormChange} />

            {/* The plan on the left, the choices on the right; one column
                whenever this pane is too narrow for two. Each panel is a
                container as well, so its rows lay themselves out by their
                own width (see `Row`). */}
            <div className="grid items-start gap-6 @4xl/plan:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] @6xl/plan:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
                <Card className="py-1 md:py-1">
                    <dl className="@container flex flex-col divide-y divide-hairline-2">
                        <Row
                            term={film ? "The film" : "The story"}
                            action={
                                <Button
                                    variant="link"
                                    size="sm"
                                    className={NOTE_LINK}
                                    onClick={onStartOver}
                                >
                                    Change
                                </Button>
                            }
                        >
                            <span className="type-h3 block">
                                {blueprint.title}
                            </span>
                            <span className="type-small block text-ink-3">
                                {blueprint.template
                                    ? `Started from the ${blueprint.template.title} template`
                                    : "Written from what you told us"}
                            </span>
                        </Row>

                        <StorylineRows
                            childId={childId}
                            childName={child.name}
                            conversationId={conversationId}
                            storyline={blueprint.storyline}
                            onChange={onStorylineChange}
                            onSwitchShape={onSwitchShape}
                            switching={composing}
                        />

                        <Row term="What it's about">
                            {film ? (
                                <span className="block">
                                    {blueprint.summary}
                                </span>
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
                                <Button
                                    variant="link"
                                    size="sm"
                                    className={NOTE_LINK}
                                    render={
                                        <Link href={`/children/${childId}`} />
                                    }
                                >
                                    Change
                                </Button>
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
                </Card>

                <Card className="py-1 md:py-1">
                    <dl
                        aria-label={
                            film
                                ? "How the film is made"
                                : "How the story is made"
                        }
                        className="@container flex flex-col divide-y divide-hairline-2"
                    >
                        <Row term="How long">
                            <span className="block">A short story</span>
                            <span className="type-small block text-ink-3">
                                {film
                                    ? "A few minutes, read aloud over its pictures."
                                    : "A few minutes at bedtime, a page at a time."}
                            </span>
                        </Row>

                        <Row
                            term="Read like"
                            action={
                                <Button
                                    variant="link"
                                    size="sm"
                                    className={NOTE_LINK}
                                    render={
                                        <Link href={`/children/${childId}`} />
                                    }
                                >
                                    Change
                                </Button>
                            }
                        >
                            <span className="block">
                                {READING_LEVEL_OPTIONS.find(
                                    (option) =>
                                        option.value === child.readingLevel,
                                )?.label ?? `For ages ${child.ageBand}`}
                            </span>
                            <span className="type-small block text-ink-3">
                                From {child.name}&rsquo;s profile.
                            </span>
                        </Row>

                        {film && choices ? (
                            <FilmChoiceRows
                                choices={choices}
                                voices={NARRATION_VOICES}
                                onChange={setPicked}
                            />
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

                        {/* Why one of these columns is shorter than the
                            other. A Book has fewer choices here because it
                            has more of them later; a Film has its settings
                            and Voice now because they are fixed once it is
                            drawn, and its Storyboard is where the rest is
                            put right (ADR 0014). */}
                        <Row term={film ? "After" : "And after"}>
                            <span className="block text-ink-2">
                                {film
                                    ? `You'll see every shot of ${child.name}'s film on a Storyboard first, and can redraw a picture or change what moves before anything is animated.`
                                    : `You'll read ${child.name}'s book before anyone else does, and can change any page — or ask for something different — as many times as you like.`}
                            </span>
                        </Row>
                    </dl>
                </Card>
            </div>

            {/* The one loud button, pinned to the foot so it is in reach
                from anywhere on the plan. */}
            <div className="sticky bottom-4 z-10 mt-auto self-start">
                <div className="glass flex flex-wrap items-center gap-x-5 gap-y-2 rounded-full p-2 pr-5">
                    {short && due ? (
                        <span className="type-small max-w-prose px-3 py-2 text-ink-2">
                            {film ? "The Storyboard" : "This book"} costs{" "}
                            {due.price} Credits and you have {due.balance}. You
                            need {due.shortBy} more to make it.
                        </span>
                    ) : (
                        <Button
                            size="lg"
                            onClick={() => onMake(film ? choices : null)}
                            disabled={
                                working || composing || (film && !choices)
                            }
                        >
                            {film
                                ? working
                                    ? "Off to the drawing desk…"
                                    : "Draw the storyboard"
                                : working
                                  ? "Off to the drawing desk…"
                                  : "Make the book"}
                        </Button>
                    )}
                    {film && filmCost ? (
                        <span className="type-small max-w-prose text-ink-2">
                            {filmCost.total} Credits in all:{" "}
                            {filmCost.storyboard.price} now for the Storyboard,{" "}
                            {filmCost.animate} when you animate it. You have{" "}
                            {filmCost.storyboard.balance}.
                        </span>
                    ) : !film && !short && cost ? (
                        <span className="type-small max-w-prose text-ink-2">
                            {cost.price} Credits. You have {cost.balance}.
                        </span>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

/**
 * Book or Film: the one choice point (ADR 0013, amended), and now the
 * loudest thing on the Blueprint.
 *
 * It was a two-segment pill in the first row of the side column — which on
 * a phone put the largest decision in the product below the whole plan,
 * two screens down, defaulted to Book and silently taken by anyone who did
 * not scroll that far. It is two cards across the top instead, each saying
 * not only what the thing is but what it costs: a Book is read first and
 * changed afterwards, a Film is made in one go and never changed at all.
 * That sentence is also the honest answer to why the Film asks more
 * questions below.
 *
 * Fixed once the thread holds a Film Story, because the fork is the
 * irreversible step and a thread makes one thing.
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
        {
            value: "book",
            label: "A book",
            icon: BookOpen,
            note: "Read together, page by page.",
            after: "You read it first, and can change anything.",
        },
        {
            value: "film",
            label: "A film",
            icon: Film,
            note: "Its pictures move, its words read aloud.",
            after: "You see a Storyboard before it is animated.",
        },
    ] as const;

    return (
        <fieldset>
            <legend className="type-small mb-2 font-medium text-ink-2">
                {fixed
                    ? "This telling is already a film"
                    : `Make it a book or a film`}
            </legend>
            <div
                role="radiogroup"
                aria-label="Book or film"
                className="grid gap-3 @2xl/plan:grid-cols-2"
            >
                {options.map((option) => {
                    const selected = form === option.value;
                    const Icon = option.icon;
                    return (
                        <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={fixed && !selected}
                            onClick={() => onChange(option.value)}
                            className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-left outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 disabled:cursor-default disabled:opacity-40 ${
                                selected
                                    ? "border-sage bg-sage-soft"
                                    : "border-hairline bg-paper hover:bg-canvas-deep"
                            }`}
                        >
                            <span
                                className={`grid size-10 shrink-0 place-items-center rounded-xl ${
                                    selected
                                        ? "bg-paper text-sage-deep"
                                        : "bg-canvas-deep text-ink-2"
                                }`}
                            >
                                <Icon className="size-5" />
                            </span>
                            <span className="flex min-w-0 flex-col gap-0.5">
                                <span className="type-h3 flex items-center gap-2">
                                    {option.label}
                                    {selected ? (
                                        <Check className="size-4 text-sage-deep" />
                                    ) : null}
                                </span>
                                <span className="type-small text-ink-2">
                                    {option.note}
                                </span>
                                <span className="type-small text-ink-3">
                                    {option.after}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>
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
            <div className="flex flex-col items-start">
                <span className="block">{summary}</span>
                <Button
                    variant="link"
                    size="sm"
                    className={NOTE_LINK}
                    onClick={() => {
                        setDraft(summary);
                        setEditing(true);
                    }}
                >
                    Change
                </Button>
            </div>
        );
    }

    const commit = () => {
        const next = draft.trim();
        setEditing(false);
        if (next.length >= 3 && next !== summary) onChange(next);
    };

    return (
        <Textarea
            value={draft}
            autoFocus
            rows={3}
            maxLength={300}
            aria-label="What this story is about"
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            className="min-h-20"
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
                    className="flex flex-wrap items-center gap-x-3 gap-y-1"
                >
                    <span className="type-small w-28 shrink-0 font-medium text-ink-2">
                        {note.label}
                    </span>
                    <Input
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
                        className="h-9 min-w-0 flex-1"
                    />
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${note.label}`}
                        onClick={() =>
                            onChange(notes.filter((_, at) => at !== index))
                        }
                    >
                        <X />
                    </Button>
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
                    <span className="type-small font-medium text-ink-2">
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
            <p className="type-small text-ink-3">
                {composed
                    ? `Written for ${childName}, from what you told us.`
                    : "The plain shape, while we have trouble reaching the planner."}
            </p>

            <ol
                className={`flex flex-col gap-2 transition-opacity duration-base ease-gentle ${
                    composing ? "opacity-50" : ""
                }`}
            >
                {arc.map((step, index) => (
                    <li key={step.beatId} className="flex gap-3">
                        <span className="type-small w-5 shrink-0 text-right text-ink-3">
                            {index + 1}
                        </span>
                        <span>
                            <span className="block font-medium">
                                {step.label}
                            </span>
                            <span className="type-small block text-ink-2">
                                {step.line}
                            </span>
                        </span>
                    </li>
                ))}
            </ol>

            {composing ? (
                <p className="type-small breathe text-ink-3">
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
                    <Textarea
                        value={instruction}
                        autoFocus
                        rows={2}
                        maxLength={300}
                        aria-label="What should be different"
                        placeholder="Gentler at the end. And she doesn't go to the hospital."
                        onChange={(event) => setInstruction(event.target.value)}
                        className="min-h-20"
                    />
                    <div className="flex items-center gap-2">
                        <Button
                            type="submit"
                            variant="outline"
                            size="sm"
                            disabled={!instruction.trim()}
                        >
                            Change it
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setAsking(false)}
                        >
                            Leave it
                        </Button>
                    </div>
                </form>
            ) : (
                <Button
                    variant="link"
                    size="sm"
                    className={`${NOTE_LINK} self-start`}
                    onClick={() => setAsking(true)}
                >
                    Something not right? Tell us what to change
                </Button>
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
        <aside>
            <Card tone="sage" className="gap-2">
                <p className="text-sage-deep">{safety.medicalDisclaimer}</p>
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                    {safety.resources.map((resource) => (
                        <li
                            key={resource.name}
                            className="type-small font-medium"
                        >
                            {resource.url ? (
                                <a
                                    href={resource.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="underline underline-offset-4"
                                >
                                    {resource.name}
                                </a>
                            ) : (
                                <span>
                                    {resource.name}
                                    {resource.phone
                                        ? ` — ${resource.phone}`
                                        : ""}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            </Card>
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
                <p className="type-small text-ink-3">
                    The words your family actually uses — the real name of the
                    comfort object, what {childName} calls you, your word for
                    the feeling. The story will use them.
                </p>
            ) : (
                <ul className="flex flex-wrap gap-1.5">
                    {lexicon.map((term) => (
                        <li key={term.canonical}>
                            <Tag className="pr-1.5">
                                <span className="text-ink-3">
                                    {term.canonical} →
                                </span>
                                <span className="text-ink">{term.family}</span>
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
                                    className="grid size-5 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-canvas-deep hover:text-ink disabled:opacity-50"
                                >
                                    <X className="size-3" />
                                </button>
                            </Tag>
                        </li>
                    ))}
                </ul>
            )}

            {adding ? (
                <form
                    className="flex flex-wrap items-end gap-2"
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
                    <label className="type-small flex min-w-0 flex-1 flex-col gap-1 text-ink-2">
                        Where we&rsquo;d say
                        <Input
                            value={canonical}
                            autoFocus
                            maxLength={60}
                            placeholder="Dad"
                            onChange={(event) =>
                                setCanonical(event.target.value)
                            }
                            className="h-9"
                        />
                    </label>
                    <label className="type-small flex min-w-0 flex-1 flex-col gap-1 text-ink-2">
                        {childName} says
                        <Input
                            value={family}
                            maxLength={60}
                            placeholder="Baba"
                            onChange={(event) => setFamily(event.target.value)}
                            className="h-9"
                        />
                    </label>
                    <div className="flex items-center gap-1">
                        <Button
                            type="submit"
                            variant="outline"
                            size="sm"
                            disabled={
                                busy || !canonical.trim() || !family.trim()
                            }
                        >
                            {busy ? "Keeping…" : "Keep it"}
                        </Button>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setAdding(false)}
                        >
                            Leave it
                        </Button>
                    </div>
                </form>
            ) : full ? (
                <p className="type-small text-ink-3">
                    Six is the most a story can carry.
                </p>
            ) : (
                <Button
                    variant="link"
                    size="sm"
                    disabled={busy}
                    className={`${NOTE_LINK} self-start`}
                    onClick={() => setAdding(true)}
                >
                    Add a family word
                </Button>
            )}
        </div>
    );
}
