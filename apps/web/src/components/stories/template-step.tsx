"use client";

import { Button } from "@bramble/ui/components/button";
import { Input } from "@bramble/ui/components/input";
import { LabelText } from "@bramble/ui/components/label-text";
import { Textarea } from "@bramble/ui/components/textarea";
import { useEffect, useState } from "react";

import type {
    BriefNote,
    GalleryScenario,
    TemplateOpening,
} from "@/types/stories";

import { BackLink, SHELL } from "./furniture";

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
                <LabelText>{scenario.title}</LabelText>
                <h1 className="type-h1 mt-3">
                    Tell us how this one goes for {childName}
                </h1>
                <p className="mt-3 max-w-prose text-ink-2">
                    Change anything that isn&rsquo;t right and leave out
                    anything you&rsquo;d rather not say. We&rsquo;ll write the
                    plan around what you put here, and you&rsquo;ll read it
                    before anything is made.
                </p>
            </header>

            {opening === null ? (
                <p className="text-ink-2">Opening the template…</p>
            ) : (
                <form
                    className="flex flex-col gap-6"
                    onSubmit={(event) => {
                        event.preventDefault();
                        submit();
                    }}
                >
                    <label className="flex flex-col gap-2">
                        <span className="type-h3">
                            What this story is about
                        </span>
                        <Textarea
                            value={summary}
                            rows={3}
                            maxLength={300}
                            autoFocus
                            onChange={(event) => setSummary(event.target.value)}
                        />
                    </label>

                    {prompts.map((label) => (
                        <label key={label} className="flex flex-col gap-2">
                            <span className="type-h3">{label}</span>
                            <Input
                                type="text"
                                value={answers[label] ?? ""}
                                maxLength={300}
                                onChange={(event) =>
                                    setAnswers((current) => ({
                                        ...current,
                                        [label]: event.target.value,
                                    }))
                                }
                            />
                        </label>
                    ))}

                    <Button
                        type="submit"
                        size="lg"
                        disabled={!ready}
                        className="self-start"
                    >
                        Plan the story
                    </Button>
                </form>
            )}
        </main>
    );
}
