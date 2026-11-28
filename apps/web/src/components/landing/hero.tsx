import {
    ArrowMark,
    BookMark,
    MoonMark,
    SparkMark,
    StarMark,
    TickMark,
} from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { KidPhoto } from "./kid-photo";

/**
 * The opening spread, and it owns the first screen: the section is sized
 * to the viewport minus the sticky top line, so a parent lands on the
 * promise and nothing else.
 *
 * A giant crayon promise, three small guarantees, one orange door — flanked
 * by two kids cut out of their backgrounds. The kids are deliberately big
 * and tilted like stickers slapped on the page; their crayon fields are
 * *smaller* than the photos so heads, hair and feet spill past the edges,
 * which is what makes them read as cutouts rather than pictures.
 *
 * The headline gets the full crayon treatment: "their own" sits on a sun
 * highlighter swipe, and "storybook" gets a hand-drawn coral squiggle
 * underneath — the two loudest drawn moments above the fold.
 *
 * One row, three tracks at lg (photo | copy | photo) so nothing overlaps
 * the headline; below lg the copy takes the full width and the two kids
 * sit side by side underneath it. All copy is placeholder until
 * marketing lands.
 */

const GUARANTEES = [
    "No credit card",
    "First story free",
    "You review every page",
] as const;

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
        <section className="relative mx-auto flex w-full max-w-7xl flex-col justify-center overflow-x-clip px-5 pt-10 pb-12 md:px-8 lg:min-h-[calc(100svh-4.75rem)] lg:pt-2 lg:pb-6">
            {/* floating crayon marks, decoration only */}
            <StarMark className="text-sun ink-rough-soft absolute top-8 left-[6%] hidden size-10 rotate-12 md:block" />
            <SparkMark className="text-sky ink-rough-soft absolute top-16 right-[8%] hidden size-9 md:block" />
            <MoonMark className="text-sage ink-rough-soft absolute bottom-24 right-[3%] hidden size-8 -rotate-12 xl:block" />

            <div className="grid grid-cols-2 items-end gap-x-4 gap-y-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2.3fr)_minmax(0,1.1fr)] lg:gap-x-2">
                <div className="col-span-2 self-center text-center lg:order-2 lg:col-span-1">
                    <p className="eyebrow text-coral text-sm md:text-base">
                        Tonight&rsquo;s bedtime story, written today
                    </p>
                    <h1 className="mt-4 text-6xl leading-[0.98] text-balance md:text-7xl xl:text-8xl">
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
                    <p className="text-muted-foreground mx-auto mt-7 max-w-xl text-pretty text-lg md:text-xl">
                        Placeholder copy: Bramble turns your child&rsquo;s week
                        — the new school, the lost tooth, the big feelings —
                        into an illustrated story PDF with them in it by name.
                    </p>

                    <ul className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
                        {GUARANTEES.map((item) => (
                            <li
                                key={item}
                                className="flex items-center gap-2 text-sm font-semibold md:text-base"
                            >
                                <TickMark className="text-sage size-5" />
                                {item}
                            </li>
                        ))}
                    </ul>

                    <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                        <Link
                            href="/register"
                            className="sketch-btn sketch-btn-solid px-10 py-4 text-lg"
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
                    <p className="hand mt-4 text-lg">
                        A finished, printable PDF in minutes.
                    </p>
                </div>

                <div className="w-full -rotate-2 lg:order-1 lg:-ml-4 lg:max-w-[340px] xl:-ml-8 xl:max-w-[420px]">
                    <KidPhoto
                        src="/kids/kid-8.png"
                        alt="A girl with a backpack waves hello, a book under her arm"
                        preload
                        className="aspect-[2/3]"
                        field="bg-sage inset-x-[12%] top-[30%] bottom-[7%] rounded-[3.5rem_3.5rem_0.75rem_3.5rem]"
                        sizes="(max-width: 1024px) 45vw, 420px"
                    />
                </div>
                <div className="w-full rotate-2 lg:order-3 lg:-mr-4 lg:ml-auto lg:max-w-[340px] xl:-mr-8 xl:max-w-[420px]">
                    <KidPhoto
                        src="/kids/kid-9.png"
                        alt="A toddler in a red beanie laughs over a little red book"
                        preload
                        className="aspect-[2/3]"
                        field="bg-sun inset-x-[12%] top-[30%] bottom-[7%] rounded-[3.5rem_3.5rem_3.5rem_0.75rem]"
                        sizes="(max-width: 1024px) 45vw, 420px"
                    />
                </div>
            </div>

            <BookMark className="text-coral ink-rough-soft absolute bottom-6 left-[2%] hidden size-8 rotate-6 xl:block" />
        </section>
    );
}
