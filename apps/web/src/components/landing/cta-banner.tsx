import { ArrowMark, StarMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { KidPhoto } from "./kid-photo";

/**
 * The last door before the footer: a big sky-blue field, one promise,
 * one button, one child.
 *
 * The cutout is pulled down into the banner's own padding so she stands
 * *on* the bottom edge of the field and is cropped by it — the card is
 * ground, not a frame around a picture. `items-end` rather than
 * `items-center` is what keeps her feet there when the copy column grows.
 */

export function CtaBanner() {
    return (
        <section className="mx-auto w-full max-w-6xl px-5 pt-4 pb-16 md:px-8">
            <div className="bg-sky relative grid items-end gap-8 overflow-hidden rounded-[2.5rem] p-8 text-white md:grid-cols-[1.4fr_1fr] md:p-14">
                <StarMark className="absolute top-8 right-10 size-7 text-white/60" />
                <div className="md:self-center">
                    <h2 className="max-w-xl text-4xl leading-tight text-balance md:text-5xl">
                        The hero already lives in your house
                    </h2>
                    <p className="mt-4 max-w-md text-pretty text-white/85">
                        Placeholder copy: it takes two minutes to describe them,
                        and tonight&rsquo;s story is free.
                    </p>
                    <Link
                        href="/register"
                        className="sketch-btn text-sky mt-6 bg-white text-base"
                    >
                        Create their first story
                        <ArrowMark className="size-4" />
                    </Link>
                </div>
                <KidPhoto
                    src="/kids/kid-2.png"
                    alt="A girl grinning in a white top"
                    className="-mb-8 aspect-[4/5] w-full max-w-[230px] justify-self-center md:-mb-14"
                    sizes="(max-width: 768px) 55vw, 230px"
                />
            </div>
        </section>
    );
}
