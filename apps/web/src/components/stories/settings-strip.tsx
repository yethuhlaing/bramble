"use client";

import {
    resolveStorySettings,
    STORY_SETTING_AXES,
    STORY_SETTING_LABELS,
    type StorySettings,
} from "@bramble/story";
import { Button } from "@bramble/ui/components/button";
import { Tag } from "@bramble/ui/components/tag";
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
            <div className="flex flex-col items-start gap-1">
                <span>{summary}</span>
                <Button
                    variant="link"
                    size="sm"
                    className="-ml-3.5 h-auto py-1 text-ink-2"
                    onClick={() => setOpen(true)}
                >
                    Change how it looks and feels
                </Button>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            {STORY_SETTING_AXES.map((axis) => {
                const entry = STORY_SETTING_LABELS[axis];
                const values = entry.values as Record<string, string>;
                return (
                    <fieldset key={axis} className="flex flex-col gap-1.5">
                        <legend className="type-small mb-1.5 font-medium text-ink-2">
                            {entry.label}
                        </legend>
                        <div
                            role="radiogroup"
                            aria-label={entry.label}
                            className="flex flex-wrap gap-1.5"
                        >
                            {Object.entries(values).map(([value, label]) => (
                                <ChoicePill
                                    key={value}
                                    selected={resolved[axis] === value}
                                    onClick={() =>
                                        onChange({
                                            ...resolved,
                                            [axis]: value,
                                        } as StorySettings)
                                    }
                                >
                                    {label}
                                </ChoicePill>
                            ))}
                        </div>
                    </fieldset>
                );
            })}
            <p className="type-small text-ink-3">
                {note ??
                    "The drawing style is ours and stays the same in every book; these change the light, the mood and the shape of the pages."}
            </p>
        </div>
    );
}

/** One choice in a group of Tags: a radio drawn as a pill, pressed when picked. */
export function ChoicePill({
    selected,
    disabled,
    title,
    onClick,
    children,
}: {
    selected: boolean;
    disabled?: boolean;
    title?: string;
    onClick: () => void;
    children: React.ReactNode;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            title={title}
            onClick={onClick}
            className="cursor-pointer rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 disabled:cursor-default disabled:opacity-40"
        >
            <Tag
                selected={selected}
                className={selected ? undefined : "hover:bg-canvas-deep"}
            >
                {children}
            </Tag>
        </button>
    );
}
