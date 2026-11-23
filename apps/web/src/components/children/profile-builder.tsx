"use client";

import { ChildCharacter } from "@bramble/ui/components/brand/child-character";
import {
    FamilyStructureScene,
    familyStructureLabel,
} from "@bramble/ui/components/brand/family-structures";
import { Mascot } from "@bramble/ui/components/brand/mascot";
import { WorldIcon } from "@bramble/ui/components/brand/world-icons";
import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

import {
    OptionCard,
    SwatchRow,
    TextAnswer,
    ToggleChip,
    WordList,
} from "./builder-controls";
import {
    BUILDER_STEPS,
    type BuilderStep,
    type ChildView,
    type ProfileDraft,
    canLeaveStep,
    draftFromChild,
    emptyDraft,
    firstUnansweredStep,
    toProfileInput,
} from "./draft";
import {
    AGE_BAND_OPTIONS,
    APPEARANCE_MARKS,
    COMFORT_OBJECTS,
    COMMON_TOPICS_TO_AVOID,
    EYE_COLOURS,
    FAMILY_STRUCTURE_OPTIONS,
    HAIR_COLOURS,
    HAIR_LENGTH_OPTIONS,
    HAIR_TEXTURE_OPTIONS,
    PET_SPECIES,
    PRONOUN_OPTIONS,
    READING_LEVEL_OPTIONS,
    SKIN_TONES,
    colourFor,
} from "./options";
import {
    childDraftKey,
    newChildDraftKey,
    useProfileDraft,
} from "./use-profile-draft";

/**
 * The profile builder (W4): building a Child's character, one friendly
 * question at a time, with a drawing that changes as the answers do.
 *
 * It is not a form. There is one question per screen, the answers are
 * pictures wherever a picture can carry the meaning, and no paragraph here is
 * longer than two sentences — except the Sensitivities step, which is the one
 * place a parent deserves full, plain words.
 *
 * ADR 0001: the Family Structure step starts with nothing chosen and refuses
 * to be skipped. ADR 0005: there is no photograph anywhere in this flow.
 *
 * Abandoning mid-flow is safe: the draft is saved to this browser after every
 * answer, and coming back says so and offers "Start over" (see
 * use-profile-draft.ts).
 */

export default function ProfileBuilder({ child }: { child?: ChildView }) {
    const router = useRouter();
    const trpc = useTRPC();

    const initial = useMemo(
        () => (child ? draftFromChild(child) : emptyDraft()),
        [child],
    );
    const key = child
        ? childDraftKey(child.id, child.profileVersionId)
        : newChildDraftKey();

    const {
        draft,
        setDraft,
        step,
        setStep,
        resumed,
        dismissResumed,
        startOver,
        forget,
    } = useProfileDraft(key, initial, child ? "review" : "name");

    /**
     * A Profile write mints a new Profile Version, and the Character Sheet
     * is bound to the version it was drawn for — so a save always leaves the
     * Child without one. Drawing it here, best-effort, means the first Story
     * does not have to wait on it; the Story flow asks for it again anyway,
     * so a failure here costs nothing but the head start.
     */
    const warmSheet = useMutation(
        trpc.characterSheet.generate.mutationOptions(),
    );

    const createChild = useMutation(
        trpc.child.create.mutationOptions({
            onSuccess: (created) => {
                forget();
                warmSheet.mutate({ childId: created.id });
                toast.success(`${created.name} is ready for their first story`);
                router.push("/home");
            },
            onError: () =>
                toast.error("That didn't save. Your answers are still here."),
        }),
    );
    const updateChild = useMutation(
        trpc.child.update.mutationOptions({
            onSuccess: (updated) => {
                forget();
                warmSheet.mutate({ childId: updated.id });
                toast.success(`${updated.name}'s character is saved`);
                router.push("/home");
            },
            onError: () =>
                toast.error("That didn't save. Your answers are still here."),
        }),
    );

    const saving = createChild.isPending || updateChild.isPending;
    const index = BUILDER_STEPS.indexOf(step);
    const canContinue = canLeaveStep(step, draft);
    const missing = firstUnansweredStep(draft);

    function patch(changes: Partial<ProfileDraft>) {
        setDraft((prev) => ({ ...prev, ...changes }));
    }

    function patchAppearance(changes: Partial<ProfileDraft["appearance"]>) {
        setDraft((prev) => ({
            ...prev,
            appearance: { ...prev.appearance, ...changes },
        }));
    }

    function goTo(next: BuilderStep) {
        setStep(next);
        if (typeof window !== "undefined") {
            window.scrollTo({ top: 0, behavior: "smooth" });
        }
    }

    function save() {
        const input = toProfileInput(draft);
        if (!input) {
            toast.error("One question still needs an answer.");
            return;
        }
        if (child) {
            updateChild.mutate({ childId: child.id, ...input });
        } else {
            createChild.mutate(input);
        }
    }

    const displayName = draft.name.trim() || "your character";

    return (
        <main className="flex-1">
            <div className="mx-auto w-full max-w-4xl px-5 pt-6 pb-40 md:px-7 md:pb-16">
                <div className="flex items-center justify-between">
                    <Link
                        href="/home"
                        className="font-semibold text-sm text-muted-foreground underline underline-offset-4 outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        Back to the room
                    </Link>
                    <p className="text-sm text-muted-foreground">
                        Question {index + 1} of {BUILDER_STEPS.length}
                    </p>
                </div>

                {resumed ? (
                    <ResumeNotice
                        onKeepGoing={dismissResumed}
                        onStartOver={startOver}
                    />
                ) : null}

                <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] md:items-start md:gap-10">
                    <CharacterPreview draft={draft} />

                    <section className="min-w-0">
                        <StepPanel
                            step={step}
                            draft={draft}
                            patch={patch}
                            patchAppearance={patchAppearance}
                            goTo={goTo}
                            missing={missing}
                        />
                    </section>
                </div>
            </div>

            <nav
                aria-label="Builder navigation"
                className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-ink bg-paper/95 px-5 py-3 backdrop-blur md:static md:mx-auto md:max-w-4xl md:border-0 md:bg-transparent md:px-7 md:pb-10"
            >
                <div className="mx-auto flex w-full max-w-4xl items-center gap-3">
                    <button
                        type="button"
                        onClick={() => {
                            const previous = BUILDER_STEPS[index - 1];
                            if (previous) goTo(previous);
                        }}
                        disabled={index === 0}
                        className="rounded-2xl border-2 border-border bg-paper px-4 py-3 font-display outline-hidden disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        Back
                    </button>

                    <ol
                        aria-hidden
                        className="hidden flex-1 items-center justify-center gap-1.5 sm:flex"
                    >
                        {BUILDER_STEPS.map((dot, dotIndex) => (
                            <li
                                key={dot}
                                className={
                                    "h-2 rounded-full transition-all duration-base ease-gentle " +
                                    (dotIndex === index
                                        ? "w-6 bg-primary"
                                        : dotIndex < index
                                          ? "w-2 bg-ink"
                                          : "w-2 bg-border")
                                }
                            />
                        ))}
                    </ol>
                    <span className="flex-1 sm:hidden" />

                    {step === "review" ? (
                        <button
                            type="button"
                            onClick={save}
                            disabled={saving || missing !== null}
                            className="rounded-full border-2 border-ink bg-primary px-6 py-3 font-semibold text-sm text-primary-foreground shadow-[0_5px_0_0_var(--coral)] outline-hidden disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            {saving
                                ? "Saving…"
                                : child
                                  ? "Save changes"
                                  : `Make ${displayName}`}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => {
                                const next = BUILDER_STEPS[index + 1];
                                if (next) goTo(next);
                            }}
                            disabled={!canContinue}
                            className="rounded-full border-2 border-ink bg-primary px-6 py-3 font-semibold text-sm text-primary-foreground shadow-[0_5px_0_0_var(--coral)] outline-hidden disabled:opacity-50 disabled:shadow-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            Next
                        </button>
                    )}
                </div>
            </nav>
        </main>
    );
}

/* ------------------------------------------------------------------ preview */

/** The drawing that changes while the Guardian chooses. */
function CharacterPreview({ draft }: { draft: ProfileDraft }) {
    const appearance = draft.appearance;
    const texture =
        HAIR_TEXTURE_OPTIONS.find((o) => o.value === appearance.hairTexture)
            ?.preview ?? "wavy";
    const length =
        HAIR_LENGTH_OPTIONS.find((o) => o.value === appearance.hairLength)
            ?.preview ?? "short";

    const chips = [
        { id: "age", label: draft.ageBand ? `Age ${draft.ageBand}` : null },
        { id: "pronouns", label: draft.pronouns || null },
        {
            id: "family",
            label: draft.familyStructure
                ? FAMILY_STRUCTURE_OPTIONS.find(
                      (o) => o.value === draft.familyStructure,
                  )?.label
                : null,
        },
        ...draft.pets.map((pet, index) => ({
            id: `pet-${index}`,
            label: pet.name || pet.species,
        })),
        { id: "comfort", label: draft.comfortObject || null },
    ].filter((chip): chip is { id: string; label: string } =>
        Boolean(chip.label),
    );

    return (
        <aside className="sticky top-3 z-10 md:top-8">
            <div className="flex items-center gap-4 rounded-xl border-2 border-ink bg-paper p-4 shadow-[0_6px_0_0_var(--ink)] md:flex-col md:gap-3 md:p-6">
                <ChildCharacter
                    skinColour={colourFor(
                        SKIN_TONES,
                        appearance.skinTone,
                        "var(--skin-light)",
                    )}
                    hairColour={colourFor(
                        HAIR_COLOURS,
                        appearance.hairColour,
                        "var(--hair-brown)",
                    )}
                    eyeColour={colourFor(
                        EYE_COLOURS,
                        appearance.eyeColour,
                        "var(--eye-brown)",
                    )}
                    hairTexture={texture}
                    hairLength={length}
                    glasses={appearance.glasses}
                    freckles={appearance.freckles}
                    wheelchair={appearance.wheelchair}
                    hearingAid={appearance.hearingAid}
                    prosthetic={appearance.prosthetic}
                    birthmark={appearance.birthmark}
                    feedingTube={appearance.feedingTube}
                    className="size-24 shrink-0 md:size-56"
                />
                <div className="min-w-0 md:text-center">
                    <p className="truncate font-display text-xl md:text-2xl">
                        {draft.name.trim() || "Someone new"}
                    </p>
                    {draft.namePronunciation.trim() ? (
                        <p className="truncate text-sm text-muted-foreground">
                            said “{draft.namePronunciation.trim()}”
                        </p>
                    ) : null}
                    {chips.length > 0 ? (
                        <ul className="mt-2 flex flex-wrap gap-1.5 md:justify-center">
                            {chips.map((chip) => (
                                <li
                                    key={chip.id}
                                    className="rounded-full bg-secondary px-2.5 py-1 text-xs"
                                >
                                    {chip.label}
                                </li>
                            ))}
                        </ul>
                    ) : null}
                </div>
            </div>
            <p className="mt-2 hidden text-center text-xs text-muted-foreground md:block">
                A sketch, not a photo. We never ask for one.
            </p>
        </aside>
    );
}

function ResumeNotice({
    onKeepGoing,
    onStartOver,
}: {
    onKeepGoing: () => void;
    onStartOver: () => void;
}) {
    return (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border-2 border-ink bg-accent p-4 sm:flex-row sm:items-center">
            <Mascot
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="size-12 shrink-0"
            />
            <p className="flex-1 text-sm">
                We kept your place from last time. Carry on, or start again from
                the first question.
            </p>
            <div className="flex gap-2">
                <button
                    type="button"
                    onClick={onStartOver}
                    className="rounded-2xl border-2 border-border bg-paper px-4 py-2 font-semibold text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                    Start over
                </button>
                <button
                    type="button"
                    onClick={onKeepGoing}
                    className="rounded-2xl border-2 border-ink bg-paper px-4 py-2 font-semibold text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                    Carry on
                </button>
            </div>
        </div>
    );
}

/* -------------------------------------------------------------------- steps */

function Question({
    title,
    aside,
    children,
}: {
    title: string;
    aside?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <div className="space-y-5">
            <div>
                <h1 className="text-2xl md:text-3xl">{title}</h1>
                {aside}
            </div>
            {children}
        </div>
    );
}

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3";

function StepPanel({
    step,
    draft,
    patch,
    patchAppearance,
    goTo,
    missing,
}: {
    step: BuilderStep;
    draft: ProfileDraft;
    patch: (changes: Partial<ProfileDraft>) => void;
    patchAppearance: (changes: Partial<ProfileDraft["appearance"]>) => void;
    goTo: (step: BuilderStep) => void;
    missing: BuilderStep | null;
}) {
    switch (step) {
        case "name":
            return (
                <Question title="Who are we drawing?">
                    <TextAnswer
                        label="Their name"
                        value={draft.name}
                        onChange={(name) => patch({ name })}
                        placeholder="Rosa"
                        autoFocus
                    />
                    <TextAnswer
                        label="How do you say it? (optional)"
                        value={draft.namePronunciation}
                        onChange={(namePronunciation) =>
                            patch({ namePronunciation })
                        }
                        placeholder="ROH-zah"
                        hint="So a story read aloud gets their name right."
                    />
                </Question>
            );

        case "age":
            return (
                <Question title="How old are they?">
                    <div role="radiogroup" aria-label="Age" className={GRID}>
                        {AGE_BAND_OPTIONS.map((option) => (
                            <OptionCard
                                key={option.value}
                                chosen={draft.ageBand === option.value}
                                onChoose={() =>
                                    patch({ ageBand: option.value })
                                }
                                label={option.label}
                                hint={option.hint}
                            >
                                <span
                                    aria-hidden
                                    className="font-display text-3xl text-primary"
                                >
                                    {option.value}
                                </span>
                            </OptionCard>
                        ))}
                    </div>
                </Question>
            );

        case "pronouns":
            return (
                <Question title="What do we call them in the story?">
                    <div
                        role="radiogroup"
                        aria-label="Pronouns"
                        className={GRID}
                    >
                        {PRONOUN_OPTIONS.map((option) => (
                            <OptionCard
                                key={option}
                                chosen={draft.pronouns === option}
                                onChoose={() => patch({ pronouns: option })}
                                label={option}
                            />
                        ))}
                    </div>
                    <TextAnswer
                        label="Something else"
                        value={
                            PRONOUN_OPTIONS.includes(
                                draft.pronouns as (typeof PRONOUN_OPTIONS)[number],
                            )
                                ? ""
                                : draft.pronouns
                        }
                        onChange={(pronouns) => patch({ pronouns })}
                        placeholder="xe/xem"
                    />
                </Question>
            );

        case "look":
            return (
                <Question title="How do they look?">
                    <SwatchRow
                        legend="Skin"
                        options={SKIN_TONES}
                        value={draft.appearance.skinTone}
                        onChange={(skinTone) => patchAppearance({ skinTone })}
                    />
                    <SwatchRow
                        legend="Hair colour"
                        options={HAIR_COLOURS}
                        value={draft.appearance.hairColour}
                        onChange={(hairColour) =>
                            patchAppearance({ hairColour })
                        }
                    />
                    <SwatchRow
                        legend="Eyes"
                        options={EYE_COLOURS}
                        value={draft.appearance.eyeColour}
                        onChange={(eyeColour) => patchAppearance({ eyeColour })}
                    />
                    <div
                        role="radiogroup"
                        aria-label="Hair texture"
                        className={GRID}
                    >
                        {HAIR_TEXTURE_OPTIONS.map((option) => (
                            <OptionCard
                                key={option.value}
                                chosen={
                                    draft.appearance.hairTexture ===
                                    option.value
                                }
                                onChoose={() =>
                                    patchAppearance({
                                        hairTexture: option.value,
                                    })
                                }
                                label={option.label}
                            >
                                <ChildCharacter
                                    aria-hidden
                                    role={undefined}
                                    aria-label={undefined}
                                    hairTexture={option.preview}
                                    hairLength="short"
                                    skinColour={colourFor(
                                        SKIN_TONES,
                                        draft.appearance.skinTone,
                                        "var(--skin-light)",
                                    )}
                                    hairColour={colourFor(
                                        HAIR_COLOURS,
                                        draft.appearance.hairColour,
                                        "var(--hair-brown)",
                                    )}
                                    className="size-16"
                                />
                            </OptionCard>
                        ))}
                    </div>
                    <div
                        role="radiogroup"
                        aria-label="Hair length"
                        className={GRID}
                    >
                        {HAIR_LENGTH_OPTIONS.map((option) => (
                            <OptionCard
                                key={option.value}
                                chosen={
                                    draft.appearance.hairLength === option.value
                                }
                                onChoose={() =>
                                    patchAppearance({
                                        hairLength: option.value,
                                    })
                                }
                                label={option.label}
                            >
                                <ChildCharacter
                                    aria-hidden
                                    role={undefined}
                                    aria-label={undefined}
                                    hairLength={option.preview}
                                    hairTexture={
                                        HAIR_TEXTURE_OPTIONS.find(
                                            (texture) =>
                                                texture.value ===
                                                draft.appearance.hairTexture,
                                        )?.preview ?? "wavy"
                                    }
                                    skinColour={colourFor(
                                        SKIN_TONES,
                                        draft.appearance.skinTone,
                                        "var(--skin-light)",
                                    )}
                                    hairColour={colourFor(
                                        HAIR_COLOURS,
                                        draft.appearance.hairColour,
                                        "var(--hair-brown)",
                                    )}
                                    className="size-16"
                                />
                            </OptionCard>
                        ))}
                    </div>
                </Question>
            );

        case "marks":
            return (
                <Question
                    title="What else is part of them?"
                    aside={
                        <p className="mt-1 text-muted-foreground">
                            Whatever you pick gets drawn, every time. Nothing
                            here is hidden or softened.
                        </p>
                    }
                >
                    <div className="flex flex-wrap gap-2.5">
                        {APPEARANCE_MARKS.map((mark) => (
                            <ToggleChip
                                key={mark.key}
                                label={mark.label}
                                on={draft.appearance[mark.key]}
                                onToggle={() =>
                                    patchAppearance({
                                        [mark.key]: !draft.appearance[mark.key],
                                    })
                                }
                            />
                        ))}
                    </div>
                </Question>
            );

        case "family":
            return (
                <Question
                    title="Who's at home?"
                    aside={
                        <p className="mt-1 text-muted-foreground">
                            This decides who turns up in the stories. Pick the
                            one that's true.
                        </p>
                    }
                >
                    <div
                        role="radiogroup"
                        aria-label="Family"
                        aria-required
                        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                    >
                        {FAMILY_STRUCTURE_OPTIONS.map((option) => (
                            <OptionCard
                                key={option.value}
                                chosen={draft.familyStructure === option.value}
                                onChoose={() =>
                                    patch({ familyStructure: option.value })
                                }
                                label={option.label}
                            >
                                <FamilyStructureScene
                                    structure={option.value}
                                    aria-label={familyStructureLabel(
                                        option.value,
                                    )}
                                    className="h-auto w-full"
                                />
                            </OptionCard>
                        ))}
                    </div>
                </Question>
            );

        case "world":
            return (
                <Question title="Who else is in their world?">
                    <div>
                        <p className="mb-2 font-semibold text-sm text-muted-foreground">
                            Pets
                        </p>
                        <div className={GRID}>
                            {PET_SPECIES.map((pet) => {
                                const chosen = draft.pets.some(
                                    (existing) =>
                                        existing.species === pet.species,
                                );
                                return (
                                    <OptionCard
                                        key={pet.species}
                                        chosen={chosen}
                                        onChoose={() =>
                                            patch({
                                                pets: chosen
                                                    ? draft.pets.filter(
                                                          (existing) =>
                                                              existing.species !==
                                                              pet.species,
                                                      )
                                                    : [
                                                          ...draft.pets,
                                                          {
                                                              species:
                                                                  pet.species,
                                                              name: "",
                                                          },
                                                      ],
                                            })
                                        }
                                        label={pet.label}
                                    >
                                        <WorldIcon
                                            name={pet.icon}
                                            aria-hidden
                                            role={undefined}
                                            aria-label={undefined}
                                            className="size-16"
                                        />
                                    </OptionCard>
                                );
                            })}
                        </div>
                    </div>

                    {draft.pets.map((pet, petIndex) => (
                        <TextAnswer
                            key={pet.species}
                            label={`What's the ${pet.species} called?`}
                            value={pet.name}
                            onChange={(name) =>
                                patch({
                                    pets: draft.pets.map((existing, i) =>
                                        i === petIndex
                                            ? { ...existing, name }
                                            : existing,
                                    ),
                                })
                            }
                            placeholder="Biscuit"
                        />
                    ))}

                    <div>
                        <p className="mb-2 font-semibold text-sm text-muted-foreground">
                            The thing they take everywhere
                        </p>
                        <div className={GRID}>
                            {COMFORT_OBJECTS.map((object) => (
                                <OptionCard
                                    key={object.value}
                                    chosen={
                                        draft.comfortObject === object.value
                                    }
                                    onChoose={() =>
                                        patch({
                                            comfortObject:
                                                draft.comfortObject ===
                                                object.value
                                                    ? ""
                                                    : object.value,
                                        })
                                    }
                                    label={object.label}
                                >
                                    <WorldIcon
                                        name={object.icon}
                                        aria-hidden
                                        role={undefined}
                                        aria-label={undefined}
                                        className="size-16"
                                    />
                                </OptionCard>
                            ))}
                        </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                        <TextAnswer
                            label="Favourite colour"
                            value={draft.favouriteColour}
                            onChange={(favouriteColour) =>
                                patch({ favouriteColour })
                            }
                            placeholder="yellow"
                        />
                        <TextAnswer
                            label="Favourite animal"
                            value={draft.favouriteAnimal}
                            onChange={(favouriteAnimal) =>
                                patch({ favouriteAnimal })
                            }
                            placeholder="owl"
                        />
                        <TextAnswer
                            label="Favourite food"
                            value={draft.favouriteFood}
                            onChange={(favouriteFood) =>
                                patch({ favouriteFood })
                            }
                            placeholder="pancakes"
                        />
                    </div>
                </Question>
            );

        case "reading":
            return (
                <Question
                    title="How do they read?"
                    aside={
                        <p className="mt-1 text-muted-foreground">
                            Nothing to do with age. It only sets the words we
                            use.
                        </p>
                    }
                >
                    <div
                        role="radiogroup"
                        aria-label="Reading"
                        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                    >
                        {READING_LEVEL_OPTIONS.map((option) => (
                            <OptionCard
                                key={option.value}
                                chosen={draft.readingLevel === option.value}
                                onChoose={() =>
                                    patch({ readingLevel: option.value })
                                }
                                label={option.label}
                                hint={option.hint}
                            />
                        ))}
                    </div>
                </Question>
            );

        case "sensitivities":
            /* The one step allowed more words: a parent telling us what hurts
               deserves to know exactly what we do with it. */
            return (
                <Question title="Anything we should keep out of their stories?">
                    <div className="space-y-3 rounded-xl border-2 border-border bg-paper p-5">
                        <p className="text-muted-foreground">
                            Some children have a subject that upsets them — a
                            stay in hospital, a pet that died, a word that sets
                            off a bad night. You can tell us here, and you can
                            leave it blank and come back later.
                        </p>
                        <p className="text-muted-foreground">
                            Whatever you write is checked against every story
                            before it reaches your child, both before it is
                            written and again afterwards. It is never used as a
                            story idea, and it is never shown to them.
                        </p>
                        <p className="text-muted-foreground">
                            This is not a medical form, and it does not need to
                            be complete. One word is useful.
                        </p>
                    </div>

                    <WordList
                        label="Subjects to stay away from"
                        placeholder="hospitals"
                        values={draft.sensitivities.topicsToAvoid}
                        suggestions={COMMON_TOPICS_TO_AVOID}
                        onChange={(topicsToAvoid) =>
                            patch({
                                sensitivities: {
                                    ...draft.sensitivities,
                                    topicsToAvoid,
                                },
                            })
                        }
                    />
                    <WordList
                        label="Words we shouldn't use"
                        help="Sometimes it's one particular word."
                        placeholder="needle"
                        values={draft.sensitivities.wordsToAvoid}
                        onChange={(wordsToAvoid) =>
                            patch({
                                sensitivities: {
                                    ...draft.sensitivities,
                                    wordsToAvoid,
                                },
                            })
                        }
                    />
                    <WordList
                        label="Things you know set them off"
                        help="Sounds, places, situations — whatever you'd warn a babysitter about."
                        placeholder="loud bangs"
                        values={draft.sensitivities.knownTriggers}
                        onChange={(knownTriggers) =>
                            patch({
                                sensitivities: {
                                    ...draft.sensitivities,
                                    knownTriggers,
                                },
                            })
                        }
                    />
                </Question>
            );

        case "review":
            return <Review draft={draft} goTo={goTo} missing={missing} />;
    }
}

/** What the builder still needs, in the words the question used. */
const MISSING_PROMPTS: Record<BuilderStep, string> = {
    name: "They still need a name.",
    age: "We still need their age.",
    pronouns: "We still need to know what to call them.",
    look: "",
    marks: "",
    family: "We still need to know who's at home.",
    world: "One of the pets still needs a name.",
    reading: "We still need to know how they read.",
    sensitivities: "",
    review: "",
};

/* ------------------------------------------------------------------- review */

function Review({
    draft,
    goTo,
    missing,
}: {
    draft: ProfileDraft;
    goTo: (step: BuilderStep) => void;
    missing: BuilderStep | null;
}) {
    const marks = APPEARANCE_MARKS.filter(
        (mark) => draft.appearance[mark.key],
    ).map((mark) => mark.label);

    const rows: { step: BuilderStep; label: string; value: string }[] = [
        {
            step: "name",
            label: "Name",
            value: draft.name.trim() || "—",
        },
        {
            step: "age",
            label: "Age",
            value: draft.ageBand ?? "—",
        },
        {
            step: "pronouns",
            label: "Called",
            value: draft.pronouns || "—",
        },
        {
            step: "look",
            label: "Look",
            value: [
                `${draft.appearance.skinTone} skin`,
                `${draft.appearance.hairLength} ${draft.appearance.hairTexture} ${draft.appearance.hairColour} hair`,
                `${draft.appearance.eyeColour} eyes`,
            ].join(", "),
        },
        {
            step: "marks",
            label: "Also",
            value: marks.length > 0 ? marks.join(", ") : "nothing added",
        },
        {
            step: "family",
            label: "Home",
            value: draft.familyStructure
                ? familyStructureLabel(draft.familyStructure)
                : "—",
        },
        {
            step: "world",
            label: "World",
            value:
                [
                    ...draft.pets.map((pet) =>
                        pet.name
                            ? `${pet.name} the ${pet.species}`
                            : pet.species,
                    ),
                    draft.comfortObject,
                    draft.favouriteColour,
                    draft.favouriteAnimal,
                    draft.favouriteFood,
                ]
                    .filter(Boolean)
                    .join(", ") || "nothing added",
        },
        {
            step: "reading",
            label: "Reading",
            value:
                READING_LEVEL_OPTIONS.find(
                    (option) => option.value === draft.readingLevel,
                )?.label ?? "—",
        },
        {
            step: "sensitivities",
            label: "Keep out",
            value:
                [
                    ...draft.sensitivities.topicsToAvoid,
                    ...draft.sensitivities.wordsToAvoid,
                    ...draft.sensitivities.knownTriggers,
                ].join(", ") || "nothing added",
        },
    ];

    return (
        <Question
            title={`This is ${draft.name.trim() || "them"}`}
            aside={
                <p className="mt-1 text-muted-foreground">
                    Change anything you like. You can come back to this at any
                    time.
                </p>
            }
        >
            {missing ? (
                <div className="flex items-center gap-3 rounded-xl border-2 border-ink bg-accent p-4">
                    <p className="flex-1 text-sm">{MISSING_PROMPTS[missing]}</p>
                    <button
                        type="button"
                        onClick={() => goTo(missing)}
                        className="shrink-0 rounded-2xl border-2 border-ink bg-paper px-4 py-2 font-semibold text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        Answer it
                    </button>
                </div>
            ) : null}

            <ul className="divide-y-2 divide-border overflow-hidden rounded-xl border-2 border-ink bg-paper">
                {rows.map((row) => (
                    <li
                        key={row.step}
                        className="flex items-center gap-3 px-4 py-3"
                    >
                        <div className="min-w-0 flex-1">
                            <p className="font-semibold text-sm text-muted-foreground">
                                {row.label}
                            </p>
                            <p className="truncate">{row.value}</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => goTo(row.step)}
                            className="shrink-0 rounded-2xl border-2 border-border px-3 py-1.5 font-semibold text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            Change
                        </button>
                    </li>
                ))}
            </ul>
        </Question>
    );
}
