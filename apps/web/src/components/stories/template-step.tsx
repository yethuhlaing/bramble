"use client";

import { useEffect, useState } from "react";

import { SquiggleWord } from "@/components/chrome/page";
import type {
    BriefNote,
    GalleryScenario,
    TemplateOpening,
} from "@/types/stories";

import { BackLink, PRIMARY, SHELL } from "./furniture";

/**
 * A Template, filled in (ADR 0009): the second door onto the Blueprint.
 *
 * This is the whole of what the catalogue does now. A Scenario knows what a
 * given situation usually involves and what it usually needs known — a new
 * baby's name, when they are due, how the child is taking it — so tapping one
 * opens those as a few plain prompts with a starting sentence above them.
 * What the Guardian writes becomes the Brief, and from there the Story is
 * composed exactly as a conversation's is: the same `plan`, the same
 * Blueprint, the same checks.
 *
 * What it deliberately is *not* is a finished book waiting to have a name
 * dropped into it. Nothing here is the story. Every prompt is optional and
 * the sentence at the top is meant to be rewritten: a Guardian who changes
 * all of it has simply written their own Brief, which is the point.
 */

export function TemplateStep({
    childName,
    scenario,
    opening,
    onBack,
    onReady,
}: {
    childName: string;
    scenario: GalleryScenario;
    /** The prefilled Brief and prompts, once the server has them. */
    opening: TemplateOpening | null;
    onBack: () => void;
    onReady: (summary: string, notes: BriefNote[]) => void;
}) {
    const [summary, setSummary] = useState("");
    const [answers, setAnswers] = useState<Record<string, string>>({});

    // The starting sentence arrives with the Template. It is seeded once, so
    // a Guardian who has started editing never has their words replaced.
    const [seeded, setSeeded] = useState(false);
    useEffect(() => {
        if (seeded || !opening) return;
        setSummary(opening.brief.summary);
        setSeeded(true);
    }, [opening, seeded]);

    const prompts = opening?.prompts ?? [];
    const ready = summary.trim().length >= 3;

    const submit = () => {
        if (!ready) return;
        const notes: BriefNote[] = prompts
            .map((label) => ({ label, value: (answers[label] ?? "").trim() }))
            .filter((note) => note.value.length > 0);
        onReady(summary.trim(), notes);
    };

    return (
        <main className={SHELL}>
            <BackLink onBack={onBack} label="Templates" />
            <header>
                <p className="eyebrow text-coral">{scenario.title}</p>
                <h1 className="mt-2 text-3xl">
                    Tell us how this one goes for{" "}
                    <SquiggleWord>{childName}</SquiggleWord>
                </h1>
                <p className="mt-2 text-muted-foreground">
                    Change anything that isn&rsquo;t right and leave out
                    anything you&rsquo;d rather not say. We&rsquo;ll write the
                    plan around what you put here, and you&rsquo;ll read it
                    before anything is made.
                </p>
            </header>

            {opening === null ? (
                <p className="text-muted-foreground">Opening the template…</p>
            ) : (
                <form
                    className="flex flex-col gap-6"
                    onSubmit={(event) => {
                        event.preventDefault();
                        submit();
                    }}
                >
                    <label className="flex flex-col gap-2">
                        <span className="font-display text-xl">
                            What this story is about
                        </span>
                        <textarea
                            value={summary}
                            rows={3}
                            maxLength={300}
                            autoFocus
                            onChange={(event) => setSummary(event.target.value)}
                            className="sketch-line bg-card w-full rounded-2xl px-5 py-4 font-display text-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        />
                    </label>

                    {prompts.map((label) => (
                        <label key={label} className="flex flex-col gap-2">
                            <span className="font-display text-lg">
                                {label}
                            </span>
                            <input
                                type="text"
                                value={answers[label] ?? ""}
                                maxLength={300}
                                onChange={(event) =>
                                    setAnswers((current) => ({
                                        ...current,
                                        [label]: event.target.value,
                                    }))
                                }
                                className="sketch-line bg-card w-full rounded-2xl px-5 py-3 font-display text-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                            />
                        </label>
                    ))}

                    <button
                        type="submit"
                        disabled={!ready}
                        className={`${PRIMARY} self-start`}
                    >
                        Plan the story
                    </button>
                </form>
            )}
        </main>
    );
}
