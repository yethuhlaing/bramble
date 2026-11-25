import {
    ArrowMark,
    BookMark,
    SparkMark,
    StarMark,
    TickMark,
} from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { KidPhoto } from "./kid-photo";

/**
 * The opening spread: a big serif promise, three small guarantees, one
 * orange door — flanked by two kids cut out of their backgrounds, each
 * standing on a flat crayon field they visibly overflow.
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

export function Hero() {
    return (
        <section className="relative mx-auto w-full max-w-6xl px-5 pt-12 pb-16 md:px-8 md:pt-16">
            {/* floating crayon marks, decoration only */}
            <StarMark className="text-sun ink-rough-soft absolute top-10 left-[6%] hidden size-8 md:block" />
            <SparkMark className="text-sky ink-rough-soft absolute top-24 right-[8%] hidden size-7 md:block" />

            <div className="grid grid-cols-2 items-end gap-x-5 gap-y-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,3.3fr)_minmax(0,0.85fr)] lg:gap-x-6">
                <div className="col-span-2 self-center text-center lg:order-2 lg:col-span-1">
                    <p className="hand text-coral text-xl">
                        Tonight&rsquo;s bedtime story, written today —
                    </p>
                    <h1 className="mt-3 text-5xl leading-[1.04] text-balance md:text-6xl xl:text-7xl">
                        Putting your child inside{" "}
                        <span className="text-coral italic">their own</span>{" "}
                        storybook
                    </h1>
                    <p className="text-muted-foreground mx-auto mt-6 max-w-xl text-lg text-pretty md:text-xl">
                        Placeholder copy: Bramble turns your child&rsquo;s week
                        — the new school, the lost tooth, the big feelings —
                        into an illustrated story PDF with them in it by name.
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

                <div className="w-full lg:order-1 lg:max-w-[230px] xl:max-w-[265px]">
                    <KidPhoto
                        src="/kids/kid-8.png"
                        alt="A girl with a backpack waves hello, a book under her arm"
                        preload
                        className="aspect-[3/4]"
                        field="bg-sage inset-x-0 top-[20%] bottom-[15%] rounded-[3.5rem_3.5rem_0.75rem_3.5rem]"
                    />
                </div>
                <div className="w-full lg:order-3 lg:ml-auto lg:max-w-[230px] xl:max-w-[265px]">
                    <KidPhoto
                        src="/kids/kid-9.png"
                        alt="A toddler in a red beanie laughs over a little red book"
                        preload
                        className="aspect-[3/4]"
                        field="bg-sun inset-x-0 top-[20%] bottom-[15%] rounded-[3.5rem_3.5rem_3.5rem_0.75rem]"
                    />
                </div>
            </div>

            <BookMark className="text-coral ink-rough-soft absolute bottom-6 left-[2%] hidden size-7 xl:block" />
        </section>
    );
}
