"use client";

import { useState } from "react";

/**
 * The hand-feel of the builder (W4): big drawn things to point at, on a
 * phone, with the thumb. No labelled input grid, no dropdowns.
 *
 * Every picker below is a real radio group or a real toggle, so the whole
 * flow is keyboard- and screen-reader-navigable without a wizard framework.
 */

const PICKABLE =
    "group relative flex cursor-pointer flex-col items-center gap-2 rounded-3xl border-2 bg-paper p-3 text-center " +
    "transition duration-fast ease-gentle outline-hidden " +
    "focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
    "hover:-translate-y-0.5 active:translate-y-0";

function chosenClasses(chosen: boolean): string {
    return chosen
        ? "border-ink shadow-[0_5px_0_0_var(--ink)] bg-secondary"
        : "border-border shadow-[0_3px_0_0_var(--border)]";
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
            <span className="font-display text-base leading-tight">{label}</span>
            {hint ? (
                <span className="text-xs text-muted-foreground">{hint}</span>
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
            <p className="mb-2 font-display text-sm text-muted-foreground">
                {legend}
            </p>
            <div className="flex flex-wrap gap-2.5">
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
                                "size-12 rounded-full border-2 outline-hidden transition duration-fast ease-gentle " +
                                "focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
                                (chosen
                                    ? "border-ink shadow-[0_0_0_3px_var(--paper),0_0_0_6px_var(--ink)] scale-110"
                                    : "border-border hover:scale-105")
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
            className={
                "rounded-full border-2 px-4 py-2.5 font-display text-base transition duration-fast ease-gentle outline-hidden " +
                "focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
                (on
                    ? "border-ink bg-secondary shadow-[0_3px_0_0_var(--ink)]"
                    : "border-border bg-paper text-muted-foreground")
            }
        >
            {on ? "✓ " : ""}
            {label}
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
            <label
                htmlFor={inputId}
                className="block font-display text-base"
            >
                {label}
            </label>
            {help ? (
                <p className="text-sm text-muted-foreground">{help}</p>
            ) : null}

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
                                className="rounded-full border-2 border-ink bg-secondary px-3 py-1.5 text-sm outline-hidden focus-visible:ring-4 focus-visible:ring-ring"
                            >
                                {value} <span aria-hidden>×</span>
                            </button>
                        </li>
                    ))}
                </ul>
            ) : null}

            <div className="flex gap-2">
                <input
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
                    className="min-w-0 flex-1 rounded-2xl border-2 border-border bg-paper px-4 py-2.5 outline-hidden focus-visible:border-ink focus-visible:ring-4 focus-visible:ring-ring"
                />
                <button
                    type="button"
                    onClick={() => add(entry)}
                    className="rounded-2xl border-2 border-ink bg-paper px-4 py-2.5 font-display outline-hidden focus-visible:ring-4 focus-visible:ring-ring"
                >
                    Add
                </button>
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
                                className="rounded-full border-2 border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground outline-hidden hover:border-ink hover:text-ink focus-visible:ring-4 focus-visible:ring-ring"
                            >
                                + {suggestion}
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
            <label htmlFor={id} className="block font-display text-base">
                {label}
            </label>
            <input
                id={id}
                value={value}
                placeholder={placeholder}
                // eslint-disable-next-line jsx-a11y/no-autofocus -- one question per screen; the answer box is the screen
                autoFocus={autoFocus}
                onChange={(event) => onChange(event.target.value)}
                className="w-full rounded-2xl border-2 border-border bg-paper px-4 py-3 text-lg outline-hidden focus-visible:border-ink focus-visible:ring-4 focus-visible:ring-ring"
            />
            {hint ? (
                <p className="text-sm text-muted-foreground">{hint}</p>
            ) : null}
        </div>
    );
}
