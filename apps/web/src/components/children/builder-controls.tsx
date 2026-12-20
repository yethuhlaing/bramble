"use client";

import { Button } from "@bramble/ui/components/button";
import { Input } from "@bramble/ui/components/input";
import { Tag } from "@bramble/ui/components/tag";
import { X } from "lucide-react";
import { useState } from "react";

/**
 * The hand-feel of the builder (W4): big things to point at, on a phone,
 * with the thumb. No labelled input grid, no dropdowns.
 *
 * Every picker below is a real radio group or a real toggle, so the whole
 * flow is keyboard- and screen-reader-navigable without a wizard framework.
 */

const PICKABLE =
    "group relative flex cursor-pointer flex-col items-center gap-2 rounded-2xl border p-3 text-center " +
    "transition-colors outline-hidden " +
    "focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/* Chosen is the one filled card; the rest are paper. */
function chosenClasses(chosen: boolean): string {
    return chosen
        ? "border-ink bg-ink text-white"
        : "border-hairline bg-paper hover:bg-canvas-deep";
}

/** One picture-and-a-word answer inside a radio group. */
export function OptionCard({
    chosen,
    onChoose,
    label,
    hint,
    children,
}: {
    chosen: boolean;
    onChoose: () => void;
    label: string;
    hint?: string;
    children?: React.ReactNode;
}) {
    return (
        <button
            type="button"
            role="radio"
            aria-checked={chosen}
            onClick={onChoose}
            className={`${PICKABLE} ${chosenClasses(chosen)}`}
        >
            {children}
            <span className="text-[14px] leading-tight font-medium">
                {label}
            </span>
            {hint ? (
                <span
                    className={`type-small ${chosen ? "text-white/70" : "text-ink-3"}`}
                >
                    {hint}
                </span>
            ) : null}
        </button>
    );
}

/** A row of colour swatches — skin, hair, eyes. */
export function SwatchRow({
    legend,
    options,
    value,
    onChange,
}: {
    legend: string;
    options: { value: string; label: string; colour: string }[];
    value: string;
    onChange: (next: string) => void;
}) {
    return (
        <div role="radiogroup" aria-label={legend}>
            <p className="type-small mb-2 font-medium text-ink-2">{legend}</p>
            <div className="flex flex-wrap gap-3">
                {options.map((option) => {
                    const chosen = option.value === value;
                    return (
                        <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={chosen}
                            aria-label={option.label}
                            title={option.label}
                            onClick={() => onChange(option.value)}
                            className={
                                "size-8 rounded-full border border-hairline outline-hidden transition-shadow " +
                                "focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 " +
                                (chosen
                                    ? "ring-2 ring-ink ring-offset-2 ring-offset-background"
                                    : "")
                            }
                            style={{ backgroundColor: option.colour }}
                        />
                    );
                })}
            </div>
        </div>
    );
}

/** An on/off trait, drawn as a chip. */
export function ToggleChip({
    on,
    onToggle,
    label,
}: {
    on: boolean;
    onToggle: () => void;
    label: string;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            onClick={onToggle}
            className="rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2"
        >
            <Tag selected={on} className="h-9 cursor-pointer px-4 text-[14px]">
                {label}
            </Tag>
        </button>
    );
}

/** A list a Guardian adds their own words to, shown as removable chips. */
export function WordList({
    label,
    help,
    placeholder,
    values,
    onChange,
    suggestions,
}: {
    label: string;
    help?: string;
    placeholder: string;
    values: string[];
    onChange: (next: string[]) => void;
    suggestions?: string[];
}) {
    const [entry, setEntry] = useState("");
    const inputId = `word-list-${label.replace(/\W+/g, "-").toLowerCase()}`;

    function add(word: string) {
        const trimmed = word.trim();
        if (!trimmed || values.includes(trimmed)) {
            setEntry("");
            return;
        }
        onChange([...values, trimmed]);
        setEntry("");
    }

    return (
        <div className="space-y-2">
            <label htmlFor={inputId} className="block font-medium">
                {label}
            </label>
            {help ? <p className="type-small text-ink-3">{help}</p> : null}

            {values.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                    {values.map((value) => (
                        <li key={value}>
                            <button
                                type="button"
                                onClick={() =>
                                    onChange(values.filter((v) => v !== value))
                                }
                                aria-label={`Remove ${value}`}
                                className="rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-sage"
                            >
                                <Tag className="cursor-pointer hover:bg-canvas-deep">
                                    {value}
                                    <X className="size-3" aria-hidden />
                                </Tag>
                            </button>
                        </li>
                    ))}
                </ul>
            ) : null}

            <div className="flex gap-2">
                <Input
                    id={inputId}
                    value={entry}
                    placeholder={placeholder}
                    onChange={(event) => setEntry(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            add(entry);
                        }
                    }}
                />
                <Button
                    variant="outline"
                    size="lg"
                    className="h-11"
                    onClick={() => add(entry)}
                >
                    Add
                </Button>
            </div>

            {suggestions && suggestions.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                    {suggestions
                        .filter((suggestion) => !values.includes(suggestion))
                        .map((suggestion) => (
                            <button
                                key={suggestion}
                                type="button"
                                onClick={() => add(suggestion)}
                                className="rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-sage"
                            >
                                <Tag className="cursor-pointer border-dashed text-ink-3 hover:text-ink">
                                    + {suggestion}
                                </Tag>
                            </button>
                        ))}
                </div>
            ) : null}
        </div>
    );
}

/** A plain text answer, styled like the rest of the builder. */
export function TextAnswer({
    label,
    value,
    onChange,
    placeholder,
    hint,
    autoFocus,
}: {
    label: string;
    value: string;
    onChange: (next: string) => void;
    placeholder?: string;
    hint?: string;
    autoFocus?: boolean;
}) {
    const id = `answer-${label.replace(/\W+/g, "-").toLowerCase()}`;

    return (
        <div className="space-y-2">
            <label htmlFor={id} className="block font-medium">
                {label}
            </label>
            <Input
                id={id}
                value={value}
                placeholder={placeholder}
                /* One question per screen, so the answer box *is* the screen. */
                autoFocus={autoFocus}
                onChange={(event) => onChange(event.target.value)}
            />
            {hint ? <p className="type-small text-ink-3">{hint}</p> : null}
        </div>
    );
}
