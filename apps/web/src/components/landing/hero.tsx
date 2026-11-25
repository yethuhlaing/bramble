import {
    ArrowMark,
    BookMark,
    SparkMark,
    StarMark,
    TickMark,
} from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { PlaceholderPhoto } from "./placeholder-photo";

/**
 * The opening spread: a big serif promise, three small guarantees, one
 * orange door — flanked by two photos of real kids mid-story, pinned on
 * crayon-coloured fields. All copy is placeholder until marketing lands.
 */

const GUARANTEES = [
    "No credit card",
    "First story free",
    "You review every page",
] as const;

export function Hero() {
    return (
        <section className="relative mx-auto w-full max-w-6xl px-5 pt-12 pb-16 md:px-8 md:pt-16">
            {/* floating crayon marks, decoration only */}
            <StarMark className="text-sun ink-rough-soft absolute top-10 left-[6%] hidden size-8 md:block" />
            <SparkMark className="text-sky ink-rough-soft absolute top-24 right-[8%] hidden size-7 md:block" />

            <div className="mx-auto max-w-3xl text-center">
                <p className="hand text-coral text-xl">
                    Tonight&rsquo;s bedtime story, written today —
                </p>
                <h1 className="mt-3 text-5xl leading-[1.04] text-balance md:text-7xl">
                    Putting your child inside{" "}
                    <span className="text-coral italic">their own</span>{" "}
                    storybook
                </h1>
                <p className="text-muted-foreground mx-auto mt-6 max-w-xl text-lg text-pretty md:text-xl">
                    Placeholder copy: Bramble turns your child&rsquo;s week —
                    the new school, the lost tooth, the big feelings — into an
                    illustrated story PDF with them in it by name.
                </p>

                <ul className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
                    {GUARANTEES.map((item) => (
                        <li
                            key={item}
                            className="flex items-center gap-2 text-sm font-semibold"
                        >
                            <TickMark className="text-sage size-4" />
                            {item}
                        </li>
                    ))}
                </ul>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                    <Link
                        href="/register"
                        className="sketch-btn sketch-btn-solid px-8 py-3.5 text-base"
                    >
                        Start their story
                        <ArrowMark className="size-4" />
                    </Link>
                    <a href="#how" className="sketch-btn bg-card text-base">
                        See how it works
                    </a>
                </div>
                <p className="hand mt-3">
                    A finished, printable PDF in minutes.
                </p>
            </div>

            {/* the flanking photos */}
            <div className="mt-12 grid grid-cols-2 items-end gap-5 md:absolute md:inset-x-0 md:top-24 md:mt-0 md:grid md:px-8 lg:px-12">
                <div className="md:max-w-[220px] lg:max-w-[260px]">
                    <PlaceholderPhoto
                        tone="sage"
                        label="Boy grinning, backpack on, mid-walk"
                        className="aspect-[4/5] rounded-[2.5rem] rounded-bl-[6rem]"
                    />
                </div>
                <div className="md:ml-auto md:max-w-[220px] lg:max-w-[260px]">
                    <PlaceholderPhoto
                        tone="sun"
                        label="Girl looking up from a picture book"
                        className="aspect-[4/5] rounded-[2.5rem] rounded-tr-[6rem]"
                    />
                </div>
            </div>

            <BookMark className="text-coral ink-rough-soft absolute bottom-8 left-[12%] hidden size-7 lg:block" />
        </section>
    );
}
