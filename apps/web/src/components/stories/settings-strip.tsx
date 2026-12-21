"use client";

import {
    resolveStorySettings,
    STORY_SETTING_AXES,
    STORY_SETTING_LABELS,
    type StorySettings,
} from "@bramble/story";
import { Tag } from "@bramble/ui/components/tag";

/**
 * The Story Settings strip (ADR 0012): the five per-Story choices that shape
 * how a Story is told and drawn — Format, Mood, Setting, Light, Season —
 * and nothing else about how it looks.
 *
 * Never *asked* (ADR 0008): every axis has a default, and a Guardian who
 * touches none of them gets a fine book. But it is shown, open, with the
 * defaults already pressed. It used to be folded behind "Change how it looks
 * and feels" on a Book and open on a Film, which left the Book's side of the
 * Blueprint looking like the product had nothing to offer it and the Film's
 * like the real thing. Showing a pre-filled choice is not interrogation; it
 * is the difference between a default and a secret.
 *
 * Tapping a pill re-renders the Blueprint for free. The Conversation can set
 * the same fields from plain words ("make it a wide book, something silly,
 * at bedtime"), which is why this edits the Brief rather than holding state
 * of its own.
 */
export function SettingsStrip({
    settings,
    onChange,
    note,
}: {
    /** As the Brief holds them; defaults fill in whatever is unset. */
    settings: Partial<StorySettings> | undefined;
    onChange: (settings: StorySettings) => void;
    /** The line under the pills, when the Book's is not the right one. */
    note?: string;
}) {
    const resolved = resolveStorySettings(settings);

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
