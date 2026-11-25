import Link from "next/link";

import { PlaceholderPhoto } from "./placeholder-photo";

/**
 * "Smart and clever kids" spread: a left-weighted heading, a line of copy
 * with the enrol door, and three loud photo tiles — one per crayon.
 */

const TILES = [
    {
        title: "Stories about their week",
        note: "Placeholder: the dentist, the new baby, the dark.",
        photo: "Girl holding books on her head, laughing",
        bg: "bg-coral",
    },
    {
        title: "Illustrated, never photographed",
        note: "Placeholder: a described likeness, drawn each time.",
        photo: "Boy holding a skateboard, mid-pose",
        bg: "bg-sage",
    },
    {
        title: "A PDF you can print tonight",
        note: "Placeholder: download, print, read at bedtime.",
        photo: "Kid with backpack, walking tall",
        bg: "bg-sky",
    },
] as const;

export function FeatureTiles() {
    return (
        <section className="mx-auto w-full max-w-6xl px-5 py-20 md:px-8">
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
                {TILES.map((tile) => (
                    <article
                        key={tile.title}
                        className={`${tile.bg} flex flex-col overflow-hidden rounded-[2rem] p-6 text-white`}
                    >
                        <h3 className="text-2xl leading-snug">{tile.title}</h3>
                        <p className="mt-1 text-sm text-white/80">
                            {tile.note}
                        </p>
                        <PlaceholderPhoto
                            tone="cream"
                            label={tile.photo}
                            className="mt-5 aspect-[4/4.4] rounded-[1.5rem]"
                        />
                    </article>
                ))}
            </div>
        </section>
    );
}
