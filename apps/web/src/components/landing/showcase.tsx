import { Button } from "@bramble/ui/components/button";
import { Dot, Tag } from "@bramble/ui/components/tag";
import { Clapperboard, FileDown, Play } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { Cutout } from "./cutout";
import { BAND_CLASS, BAND_NIGHT_CLASS } from "./hero-band";
import { FEATURED, SHELF, type SamplePage, type SampleStory } from "./samples";
import { Section, SectionTitle } from "./section";

/**
 * The thing itself. One story, shown twice: the film you press play on
 * and the pages you print. Under it, three more off the shelf.
 *
 * This is the one light band on the page below the hero, because the
 * outputs are what the page is selling. Every piece of media sits on a
 * plate inside it, never straight on the gradient.
 */
export function Showcase() {
    return (
        <Section id="showcase">
            <div
                className={`overflow-hidden rounded-[28px] px-5 py-14 md:px-12 md:py-20 ${BAND_CLASS}`}
            >
                <SectionTitle
                    label="What you get tonight"
                    line1="A book to hold,"
                    line2="and a film to watch."
                    sub="Every conversation becomes both. Read the pages, press play, print it on Sunday."
                />

                <div className="mt-14 grid gap-4 md:grid-cols-[1.15fr_1fr]">
                    <FilmCard story={FEATURED} />
                    <BookCard story={FEATURED} />
                </div>

                <ul className="mt-4 grid gap-4 sm:grid-cols-3">
                    {SHELF.map((story) => (
                        <li key={story.title}>
                            <StoryCover story={story} />
                        </li>
                    ))}
                </ul>
            </div>
        </Section>
    );
}

/** The film: a real <video> when there is one, otherwise a poster that opens the Home. */
function FilmCard({ story }: { story: SampleStory }) {
    const { film } = story;
    return (
        <article
            className={`flex flex-col gap-5 rounded-[24px] p-4 md:p-5 ${BAND_NIGHT_CLASS}`}
        >
            <div className="media-plate aspect-video rounded-2xl">
                {film.src ? (
                    <video
                        src={film.src}
                        poster={film.poster ?? undefined}
                        controls
                        playsInline
                        preload="none"
                        className="size-full object-cover"
                    />
                ) : (
                    <Link
                        href="/home"
                        aria-label={`Watch a sample film: ${story.title}`}
                        className="group absolute inset-0 block outline-hidden focus-visible:ring-2 focus-visible:ring-ember-glow focus-visible:ring-inset"
                    >
                        {film.poster ? (
                            <Image
                                src={film.poster}
                                alt=""
                                fill
                                sizes="(min-width: 768px) 55vw, 100vw"
                                className="object-cover"
                            />
                        ) : (
                            <div className="absolute right-[8%] bottom-0 left-[52%] top-[12%]">
                                <Cutout
                                    n={story.kid}
                                    sizes="(min-width: 768px) 25vw, 50vw"
                                />
                            </div>
                        )}
                        <span className="absolute inset-0 grid place-items-center">
                            <span className="grid size-16 place-items-center rounded-full bg-ember text-night shadow-[0_18px_40px_-10px_oklch(0_0_0/0.6)] transition-transform group-hover:scale-105">
                                <Play className="ml-0.5 size-6 fill-current" />
                            </span>
                        </span>
                        <span className="glass-dark absolute right-3 bottom-3 rounded-full px-2.5 py-1 text-[12px] font-medium">
                            {film.duration}
                        </span>
                    </Link>
                )}
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3 px-1">
                <div>
                    <p className="type-small text-paper/55">{story.child}</p>
                    <h3 className="type-h3 text-paper">{story.title}</h3>
                </div>
                <div className="flex gap-2">
                    <Tag className="border-night-3 bg-night-2 text-paper/80">
                        <Clapperboard className="size-3.5" /> Film
                    </Tag>
                    <Tag className="border-night-3 bg-night-2 text-paper/80">
                        Narrated
                    </Tag>
                </div>
            </div>
        </article>
    );
}

/** The book: one open spread, then the download. */
function BookCard({ story }: { story: SampleStory }) {
    return (
        <article className="flex flex-col gap-5 rounded-[24px] border border-hairline bg-paper p-4 md:p-5">
            <div className="media-plate rounded-2xl p-3 md:p-4">
                <div className="grid grid-cols-2 gap-1.5">
                    <Page page={story.spread[0]} kid={story.kid} />
                    <Page page={story.spread[1]} kid={story.kid} />
                </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3 px-1">
                <div>
                    <p className="type-small text-ink-3">
                        {story.pages} pages · print-ready
                    </p>
                    <h3 className="type-h3">{story.title}</h3>
                </div>
                <Button
                    variant="outline"
                    size="sm"
                    render={
                        story.pdf ? (
                            <a href={story.pdf} download />
                        ) : (
                            <Link href="/home" />
                        )
                    }
                >
                    <FileDown /> Sample PDF
                </Button>
            </div>
        </article>
    );
}

/** One page of the spread: the real render, or a drawn stand-in. */
function Page({ page, kid }: { page: SamplePage; kid: number }) {
    return (
        <div className="relative aspect-[3/4] overflow-hidden rounded-md bg-paper shadow-[0_0_0_1px_var(--hairline)]">
            {page.src ? (
                <Image
                    src={page.src}
                    alt=""
                    fill
                    sizes="(min-width: 768px) 20vw, 45vw"
                    className="object-cover"
                />
            ) : (
                <div className="flex h-full flex-col p-2.5 md:p-3">
                    <div className="relative aspect-[4/3] overflow-hidden rounded bg-sage-mist">
                        <div className="absolute inset-x-[28%] top-[8%] bottom-0">
                            <Cutout n={kid} sizes="15vw" />
                        </div>
                    </div>
                    <p className="mt-2.5 flex-1 text-[11px] leading-[1.5] text-ink-2 md:text-[12px]">
                        {page.text}
                    </p>
                    <p className="text-right text-[10px] text-ink-3">
                        {page.number}
                    </p>
                </div>
            )}
        </div>
    );
}

/** A cover on the shelf: the picture, then the title and what it comes as. */
function StoryCover({ story }: { story: SampleStory }) {
    return (
        <Link
            href="/home"
            className="group flex flex-col gap-3 rounded-2xl outline-hidden focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2"
        >
            <div className="media-plate aspect-[4/3] rounded-2xl">
                <div className="absolute inset-x-[25%] top-[10%] bottom-0 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]">
                    <Cutout
                        n={story.kid}
                        sizes="(min-width: 640px) 30vw, 90vw"
                    />
                </div>
                <span className="glass absolute bottom-3 left-3 rounded-full px-2.5 py-1 text-[12px] font-medium text-ink">
                    {story.situation}
                </span>
            </div>
            <div className="px-1">
                <p className="type-small text-ink-3">{story.child}</p>
                <h3 className="type-h3 group-hover:text-sage-deep">
                    {story.title}
                </h3>
                <p className="type-small mt-1 flex items-center gap-1.5 text-ink-2">
                    <Dot /> {story.pages}-page book · {story.film.duration} film
                </p>
            </div>
        </Link>
    );
}
