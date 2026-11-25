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
 * The opening spread, and it owns the first screen: the section is sized
 * to the viewport minus the sticky top line, so a parent lands on the
 * promise and nothing else.
 *
 * A big serif promise, three small guarantees, one orange door — flanked
 * by two kids cut out of their backgrounds. The crayon field behind each
 * one is deliberately *smaller* than the photo: head, hair and feet spill
 * past it, which is what makes them read as cutouts rather than pictures.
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
        <section className="relative mx-auto flex w-full max-w-6xl flex-col justify-center px-5 pt-10 pb-12 md:px-8 lg:min-h-[calc(100svh-5.25rem)] lg:pt-4 lg:pb-8">
            {/* floating crayon marks, decoration only */}
            <StarMark className="text-sun ink-rough-soft absolute top-10 left-[4%] hidden size-8 md:block" />
            <SparkMark className="text-sky ink-rough-soft absolute top-24 right-[6%] hidden size-7 md:block" />

            <div className="grid grid-cols-2 items-end gap-x-4 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.5fr)_minmax(0,1fr)] lg:gap-x-4">
                <div className="col-span-2 self-center text-center lg:order-2 lg:col-span-1">
                    <p className="hand text-coral text-xl">
                        Tonight&rsquo;s bedtime story, written today —
                    </p>
                    <h1 className="mt-3 text-5xl leading-[1.04] text-balance md:text-6xl xl:text-7xl">
                        Putting your child inside{" "}
                        <span className="text-coral italic">their own</span>{" "}
                        storybook
                    </h1>
                    <p className="text-muted-foreground mx-auto mt-5 max-w-lg text-pretty md:text-lg">
                        Placeholder copy: Bramble turns your child&rsquo;s week
                        — the new school, the lost tooth, the big feelings —
                        into an illustrated story PDF with them in it by name.
                    </p>

                    <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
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

                    <div className="mt-7 flex flex-wrap items-center justify-center gap-4">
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

                <div className="w-full lg:order-1 lg:max-w-[260px] xl:max-w-[310px]">
                    <KidPhoto
                        src="/kids/kid-8.png"
                        alt="A girl with a backpack waves hello, a book under her arm"
                        preload
                        className="aspect-[2/3]"
                        field="bg-sage inset-x-[12%] top-[30%] bottom-[7%] rounded-[3.5rem_3.5rem_0.75rem_3.5rem]"
                        sizes="(max-width: 1024px) 45vw, 310px"
                    />
                </div>
                <div className="w-full lg:order-3 lg:ml-auto lg:max-w-[260px] xl:max-w-[310px]">
                    <KidPhoto
                        src="/kids/kid-9.png"
                        alt="A toddler in a red beanie laughs over a little red book"
                        preload
                        className="aspect-[2/3]"
                        field="bg-sun inset-x-[12%] top-[30%] bottom-[7%] rounded-[3.5rem_3.5rem_3.5rem_0.75rem]"
                        sizes="(max-width: 1024px) 45vw, 310px"
                    />
                </div>
            </div>

            <BookMark className="text-coral ink-rough-soft absolute bottom-6 left-[2%] hidden size-7 xl:block" />
        </section>
    );
}
