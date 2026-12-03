import { ArrowMark, MoonMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { StorySpread } from "./story-spread";

/**
 * The opening spread. Copy on the left, the product on the right: an open
 * storybook so the first screen shows what a parent gets, not just tells.
 *
 * The headline keeps the crayon treatment ("their own" on a sun swipe,
 * "storybook" squiggled in coral). One door, one line of reassurance
 * under it — nothing else competes with the book.
 *
 * From `lg` up it is exactly one screen tall: the viewport minus the
 * sticky top line (`--landing-nav-h`), with the content centred in what
 * is left, so a parent on a laptop sees the promise and the book and
 * nothing else, and the next section is a deliberate scroll away. Below
 * `lg` the two halves stack and are taller than any phone, so pinning a
 * height there would only crush them — it grows naturally instead.
 */

/** Hand-drawn squiggle that underlines the last word of the promise. */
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

export function Hero() {
    return (
        <section className="relative mx-auto flex w-full max-w-6xl flex-col justify-center overflow-x-clip px-5 pt-10 pb-14 md:px-8 lg:min-h-[calc(100svh-var(--landing-nav-h))] lg:pt-6 lg:pb-10">
            <MoonMark className="text-sage ink-rough-soft absolute top-10 right-[2%] hidden size-8 -rotate-12 xl:block" />

            <div className="grid items-center gap-x-12 gap-y-12 lg:grid-cols-[1.05fr_1fr]">
                <div className="text-center lg:text-left">
                    <p className="eyebrow text-coral text-sm md:text-base">
                        Tonight&rsquo;s bedtime story, written today
                    </p>
                    <h1 className="mt-4 text-5xl leading-[0.98] text-balance md:text-6xl xl:text-7xl">
                        Putting your child inside{" "}
                        <span className="relative inline-block whitespace-nowrap">
                            <span
                                aria-hidden
                                className="bg-sun/45 absolute inset-x-[-0.15em] top-[14%] bottom-[6%] -rotate-1 rounded-[0.3em]"
                            />
                            <span className="text-coral relative italic">
                                their own
                            </span>
                        </span>{" "}
                        <span className="relative inline-block">
                            storybook
                            <SquiggleUnderline className="text-coral ink-rough-soft absolute -bottom-[0.22em] left-0 h-[0.22em] w-full" />
                        </span>
                    </h1>
                    <p className="text-muted-foreground mx-auto mt-6 max-w-lg text-pretty text-lg md:text-xl lg:mx-0">
                        Placeholder copy: Bramble turns your child&rsquo;s week
                        — the new school, the lost tooth, the big feelings —
                        into an illustrated story PDF with them in it by name.
                    </p>

                    <div className="mt-8 flex flex-wrap items-center justify-center gap-4 lg:justify-start">
                        <Link
                            href="/register"
                            className="sketch-btn sketch-btn-solid px-9 py-4 text-lg"
                        >
                            Start their story
                            <ArrowMark className="size-5" />
                        </Link>
                        <a
                            href="#how"
                            className="sketch-btn bg-card px-7 py-4 text-lg"
                        >
                            See how it works
                        </a>
                    </div>
                    <p className="hand mt-4 text-base">
                        First story free · no credit card · you read every page
                        first.
                    </p>
                </div>

                <StorySpread className="mx-auto w-full max-w-[560px] lg:max-w-none" />
            </div>
        </section>
    );
}
