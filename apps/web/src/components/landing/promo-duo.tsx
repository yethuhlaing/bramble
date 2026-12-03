import { StarMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { KidPhoto } from "./kid-photo";

/**
 * The two-card spread: a wide sunny card with a child standing in it, and
 * a tall orange card that shouts. Both doors lead to /register.
 *
 * The sunny card's cutout is pulled into the card's bottom padding and
 * clipped by the card's radius, so he stands on the yellow rather than
 * floating in a box of it.
 */

export function PromoDuo() {
    return (
        <section className="mx-auto grid w-full max-w-6xl gap-5 px-5 py-12 md:grid-cols-[1.6fr_1fr] md:px-8 md:py-16">
            <article className="bg-sun text-ink grid items-end gap-6 overflow-hidden rounded-[2rem] p-8 sm:grid-cols-[1.2fr_1fr] md:p-10">
                <div className="sm:self-center">
                    <h3 className="text-3xl leading-tight text-balance">
                        Confidence that builds a brighter bedtime
                    </h3>
                    <p className="mt-3 text-sm text-pretty opacity-80">
                        Placeholder copy: stories that meet your child exactly
                        where this week left them — and send them to sleep ten
                        feet taller.
                    </p>
                    <Link
                        href="/register"
                        className="sketch-btn sketch-btn-solid mt-5"
                    >
                        Write tonight&rsquo;s story
                    </Link>
                </div>
                <KidPhoto
                    src="/kids/kid-6.png"
                    alt="A boy with his arms folded, chin up"
                    className="-mb-8 aspect-[4/5] w-full max-w-[240px] justify-self-center md:-mb-10 md:justify-self-end"
                    sizes="(max-width: 640px) 50vw, 240px"
                />
            </article>

            <article className="bg-coral relative overflow-hidden rounded-[2rem] p-8 text-white md:p-10">
                <StarMark className="absolute top-6 right-6 size-7 text-white/70" />
                <h3 className="text-3xl leading-tight text-balance">
                    Helping kids meet their big feelings
                </h3>
                <p className="mt-3 text-sm text-pretty text-white/85">
                    Placeholder copy: a gentle story is the oldest way through a
                    hard week. Bramble writes one on demand.
                </p>
                <Link
                    href="/register"
                    className="sketch-btn text-coral mt-5 bg-white"
                >
                    Learn more
                </Link>
            </article>
        </section>
    );
}
