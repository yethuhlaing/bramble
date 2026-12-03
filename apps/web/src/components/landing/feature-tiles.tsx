import {
    BookMark,
    SparkMark,
    StarMark,
} from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { KidPhoto } from "./kid-photo";

/**
 * "Smart little heroes" spread: a left-weighted heading, a line of copy
 * with the enrol door, and three loud photo tiles — one per crayon.
 *
 * Each tile *is* the photo's background: the cutout stands straight on the
 * colour, over a chalk doodle, and is bled out to the tile's own edges so
 * the child is as big as the card allows.
 *
 * The photo slot is pushed down with `mt-auto`, which is the whole trick.
 * The three tiles are stretched to one height by the grid, but their
 * headings are not the same number of lines — so a slot that merely
 * followed its heading would start lower in one card than the next and
 * the children would float at three different heights with coloured dead
 * space under their feet. Anchored to the bottom instead, every child
 * stands on the card's own bottom edge whatever the heading above did,
 * and the slack opens up above them where it is just colour.
 */

const TILES = [
    {
        title: "Stories about their week",
        note: "Placeholder: the dentist, the new baby, the dark.",
        src: "/kids/kid-7.png",
        doodle: StarMark,
        alt: "A girl in a pink beanie carries a stack of books",
        bg: "bg-coral",
    },
    {
        title: "Illustrated, never photographed",
        note: "Placeholder: a described likeness, drawn each time.",
        src: "/kids/kid-3.png",
        doodle: SparkMark,
        alt: "A child lifts a globe above their head",
        bg: "bg-sage",
    },
    {
        title: "A PDF you can print tonight",
        note: "Placeholder: download, print, read at bedtime.",
        src: "/kids/kid-4.png",
        doodle: BookMark,
        alt: "A boy holds a football up high",
        bg: "bg-sky",
    },
] as const;

export function FeatureTiles() {
    return (
        <section className="mx-auto w-full max-w-6xl px-5 py-12 md:px-8 md:py-16">
            <div className="grid items-end gap-6 md:grid-cols-[1.2fr_1fr]">
                <h2 className="text-4xl leading-tight text-balance md:text-5xl">
                    Smart little heroes, ready to{" "}
                    <span className="text-coral italic">fly high</span>
                </h2>
                <div className="md:justify-self-end">
                    <p className="text-muted-foreground max-w-sm text-pretty">
                        Placeholder copy: every book is written around one child
                        — one night, one lesson, one small victory at a time.
                    </p>
                    <Link href="/register" className="sketch-btn bg-card mt-4">
                        Make their first book
                    </Link>
                </div>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-3">
                {TILES.map(({ title, note, src, alt, bg, doodle: Doodle }) => (
                    <article
                        key={title}
                        className={`${bg} relative flex flex-col overflow-hidden rounded-[2rem] px-6 pt-6 text-white`}
                    >
                        <h3 className="relative z-10 text-2xl leading-snug text-balance">
                            {title}
                        </h3>
                        <p className="relative z-10 mt-1 text-sm text-white/80">
                            {note}
                        </p>
                        <div className="relative mt-auto -mr-6 -mb-px -ml-6 pt-6">
                            <Doodle className="absolute top-[10%] left-1/2 h-1/3 w-1/3 -translate-x-1/2 text-white/25" />
                            <KidPhoto
                                src={src}
                                alt={alt}
                                className="aspect-[4/5]"
                                sizes="(max-width: 640px) 90vw, 340px"
                            />
                        </div>
                    </article>
                ))}
            </div>
        </section>
    );
}
