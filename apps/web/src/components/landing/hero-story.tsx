"use client";

import { ArrowMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";
import { useId, useState } from "react";

import { StorySpread } from "./story-spread";

/**
 * The hero's moving part. One text field, and everything with a name in
 * it — the headline and the open book below — rewrites as the parent
 * types. That is the whole pitch of the product shown in two seconds, so
 * it is the only state on the landing page.
 *
 * The name never leaves the browser: it is not sent anywhere and not put
 * in the register link. A parent who starts their story types it again,
 * properly, inside the product.
 */

/** Hand-drawn squiggle that underlines the child's name in the promise. */
function SquiggleUnderline({ className }: { className?: string }) {
    return (
        <svg
            aria-hidden
            viewBox="0 0 220 22"
            fill="none"
            className={className}
            preserveAspectRatio="none"
        >
            <path
                d="M4 14 C 30 4, 52 18, 78 11 S 128 4, 152 12 S 198 16, 216 8"
                stroke="currentColor"
                strokeWidth="7"
                strokeLinecap="round"
            />
        </svg>
    );
}

const NAME_MAX = 20;

export function HeroStory() {
    const [name, setName] = useState("");
    const id = useId();
    const who = name.trim();

    return (
        <>
            <div className="mx-auto max-w-3xl text-center">
                <p className="hand text-base md:text-lg">
                    Tonight&rsquo;s bedtime story, written today
                </p>
                <h1 className="mt-3 text-5xl leading-[1.02] text-balance md:text-6xl xl:text-7xl">
                    Tonight&rsquo;s story stars{" "}
                    <span className="relative inline-block whitespace-nowrap">
                        <span className="text-coral">
                            {who || "your child"}
                        </span>
                        <SquiggleUnderline className="text-coral ink-rough-soft absolute -bottom-[0.18em] left-0 h-[0.22em] w-full" />
                    </span>
                    .
                </h1>
                <p className="text-muted-foreground mx-auto mt-6 max-w-xl text-pretty text-lg md:text-xl">
                    Bramble turns your child&rsquo;s week — the new school, the
                    lost tooth, the big feelings — into an illustrated storybook
                    with them in it by name. You read every page first.
                </p>

                <form
                    className="mx-auto mt-8 flex max-w-xl flex-col items-stretch gap-3 sm:flex-row sm:items-center"
                    onSubmit={(e) => e.preventDefault()}
                >
                    <label htmlFor={id} className="sr-only">
                        Your child&rsquo;s first name
                    </label>
                    <input
                        id={id}
                        type="text"
                        value={name}
                        maxLength={NAME_MAX}
                        autoComplete="off"
                        autoCapitalize="words"
                        spellCheck={false}
                        placeholder="Type their first name…"
                        onChange={(e) => setName(e.target.value)}
                        className="bg-card text-foreground placeholder:text-muted-foreground border-ink focus-visible:ring-coral/40 font-heading h-14 w-full min-w-0 rounded-full sm:flex-1 border-2 px-6 text-lg font-bold outline-none focus-visible:ring-4"
                    />
                    <Link
                        href="/register"
                        className="sketch-btn sketch-btn-solid h-14 shrink-0 px-8 text-lg"
                    >
                        Start their story
                        <ArrowMark className="size-5" />
                    </Link>
                </form>
                <p className="hand mt-4 text-sm md:text-base">
                    First story free · no credit card · the name you type stays
                    on this page.
                </p>
            </div>

            <StorySpread
                name={who}
                className="mx-auto mt-12 w-full max-w-[560px] sm:max-w-[760px] lg:mt-14 lg:max-w-[860px]"
            />
        </>
    );
}
