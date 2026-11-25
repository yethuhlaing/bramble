import { ArrowMark, StarMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { PlaceholderPhoto } from "./placeholder-photo";

/**
 * The last door before the footer: a big sky-blue field, one promise,
 * one button, one photo.
 */

export function CtaBanner() {
    return (
        <section className="mx-auto w-full max-w-6xl px-5 pt-6 pb-20 md:px-8">
            <div className="bg-sky relative grid items-center gap-8 overflow-hidden rounded-[2.5rem] p-8 text-white md:grid-cols-[1.4fr_1fr] md:p-14">
                <StarMark className="absolute top-8 right-10 size-7 text-white/60" />
                <div>
                    <h2 className="max-w-xl text-4xl leading-tight text-balance md:text-5xl">
                        The hero already lives in your house
                    </h2>
                    <p className="mt-4 max-w-md text-pretty text-white/85">
                        Placeholder copy: it takes two minutes to describe them,
                        and tonight&rsquo;s story is free.
                    </p>
                    <Link
                        href="/register"
                        className="sketch-btn text-sky mt-6 border-transparent bg-white text-base"
                    >
                        Create their first story
                        <ArrowMark className="size-4" />
                    </Link>
                </div>
                <PlaceholderPhoto
                    tone="cream"
                    label="Parent and child reading under a blanket"
                    className="aspect-[4/3] rounded-[1.5rem]"
                />
            </div>
        </section>
    );
}
