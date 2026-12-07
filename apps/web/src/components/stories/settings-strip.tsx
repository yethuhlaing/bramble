"use client";

import {
    resolveStorySettings,
    STORY_SETTING_AXES,
    STORY_SETTING_LABELS,
    type StorySettings,
} from "@bramble/story";
import { useState } from "react";

/**
 * The Story Settings strip (ADR 0012): the five per-Story choices that shape
 * how a Story is told and drawn — Format, Mood, Setting, Light, Season —
 * and nothing else about how it looks.
 *
 * Collapsed by default and never asked (ADR 0008): every axis has a default,
 * and a Guardian who never opens this gets a fine book. Opening it shows
 * every value as a pill; tapping one re-renders the Blueprint for free. The
 * Conversation can set the same fields from plain words ("make it a wide
 * book, something silly, at bedtime"), which is why this edits the Brief
 * rather than holding state of its own.
 */
export function SettingsStrip({
    settings,
    onChange,
    alwaysOpen = false,
    note,
}: {
    /** As the Brief holds them; defaults fill in whatever is unset. */
    settings: Partial<StorySettings> | undefined;
    onChange: (settings: StorySettings) => void;
    /**
     * Every axis shown as a choice from the start, never collapsed: a Film
     * is made blind (ADR 0013), so its settings are an explicit pass.
     */
    alwaysOpen?: boolean;
    /** The line under the pills, when the Book's is not the right one. */
    note?: string;
}) {
    const resolved = resolveStorySettings(settings);
    const [open, setOpen] = useState(alwaysOpen || settings !== undefined);

    const summary = STORY_SETTING_AXES.map((axis) => {
        const values = STORY_SETTING_LABELS[axis].values as Record<
            string,
            string
        >;
        return values[resolved[axis]] ?? resolved[axis];
    }).join(" · ");

    if (!open) {
        return (
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="text-left"
            >
                <span className="block">{summary}</span>
                <span className="hand mt-1 inline-block text-sm underline decoration-ink/25 underline-offset-4">
                    Change how it looks and feels
                </span>
            </button>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            {STORY_SETTING_AXES.map((axis) => {
                const entry = STORY_SETTING_LABELS[axis];
                const values = entry.values as Record<string, string>;
                return (
                    <fieldset key={axis} className="flex flex-col gap-1.5">
                        <legend className="text-muted-foreground text-sm font-semibold">
                            {entry.label}
                        </legend>
                        <div
                            role="radiogroup"
                            aria-label={entry.label}
                            className="flex flex-wrap gap-2"
                        >
                            {Object.entries(values).map(([value, label]) => {
                                const selected = resolved[axis] === value;
                                return (
                                    <button
                                        key={value}
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        onClick={() =>
                                            onChange({
                                                ...resolved,
                                                [axis]: value,
                                            } as StorySettings)
                                        }
                                        className={`rounded-full border-2 px-3 py-1 text-sm transition duration-fast ease-gentle ${
                                            selected
                                                ? "border-ink bg-primary text-primary-foreground"
                                                : "border-ink/20 bg-card hover:border-ink/50"
                                        }`}
                                    >
                                        {label}
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>
                );
            })}
            <p className="text-muted-foreground text-sm">
                {note ??
                    "The drawing style is ours and stays the same in every book; these change the light, the mood and the shape of the pages."}
            </p>
        </div>
    );
}
