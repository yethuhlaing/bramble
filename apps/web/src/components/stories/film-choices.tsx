"use client";

import type { StorySettings } from "@bramble/story";

import type { FilmChoices, VoiceOption } from "@/types/films";

import { Row } from "./furniture";
import { SettingsStrip } from "./settings-strip";

/**
 * The Film's explicit pass (ADR 0013): the five Story Settings open on the
 * page rather than folded behind "Change how it looks", the Voice that reads
 * it, and whether an Ambience plays under the reading. Every one is
 * preselected — the thread's settings, the first committed Voice, Ambience
 * on — so a tired Guardian has nothing to do here unless something is
 * wrong. "Make the film" records whatever is on screen as the confirmed
 * choices and makes the Film from them in one tap: there is no separate
 * confirm step, because the button is the confirmation. The pills are the
 * Book's settings strip's, so the two doors feel like one product.
 */
export function FilmChoiceRows({
    choices,
    voices,
    onChange,
}: {
    choices: FilmChoices;
    voices: readonly VoiceOption[];
    onChange: (next: FilmChoices) => void;
}) {
    return (
        <>
            <Row term="How it looks">
                <SettingsStrip
                    settings={choices.settings}
                    alwaysOpen
                    note="The drawing style is ours and stays the same in every film; these change the light, the mood and the shape of the picture."
                    onChange={(settings: StorySettings) =>
                        onChange({ ...choices, settings })
                    }
                />
            </Row>

            <Row term="Who reads it">
                <fieldset className="flex flex-col gap-1.5">
                    <legend className="sr-only">Voice</legend>
                    <div
                        role="radiogroup"
                        aria-label="Voice"
                        className="flex flex-wrap gap-2"
                    >
                        {voices.map((voice) => (
                            <Pill
                                key={voice.id}
                                selected={choices.voice === voice.id}
                                title={voice.description}
                                onClick={() =>
                                    onChange({ ...choices, voice: voice.id })
                                }
                            >
                                {voice.name}
                            </Pill>
                        ))}
                    </div>
                    <p className="text-muted-foreground text-sm">
                        {voices.find((voice) => voice.id === choices.voice)
                            ?.description ?? "A stock voice reads every page."}
                    </p>
                </fieldset>
            </Row>

            <Row term="Under it">
                <fieldset className="flex flex-col gap-1.5">
                    <legend className="sr-only">Ambience</legend>
                    <div
                        role="radiogroup"
                        aria-label="Ambience"
                        className="flex flex-wrap gap-2"
                    >
                        <Pill
                            selected={choices.ambience}
                            onClick={() =>
                                onChange({ ...choices, ambience: true })
                            }
                        >
                            A quiet ambience
                        </Pill>
                        <Pill
                            selected={!choices.ambience}
                            onClick={() =>
                                onChange({ ...choices, ambience: false })
                            }
                        >
                            Just the voice
                        </Pill>
                    </div>
                    <p className="text-muted-foreground text-sm">
                        A low background track chosen by the mood, or nothing
                        but the reading.
                    </p>
                </fieldset>
            </Row>
        </>
    );
}

/** The settings strip's pill, in the same ink. */
function Pill({
    selected,
    title,
    onClick,
    children,
}: {
    selected: boolean;
    title?: string;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={selected}
            title={title}
            onClick={onClick}
            className={`rounded-full border-2 px-3 py-1 text-sm transition duration-fast ease-gentle ${
                selected
                    ? "border-ink bg-primary text-primary-foreground"
                    : "border-ink/20 bg-card hover:border-ink/50"
            }`}
        >
            {children}
        </button>
    );
}
