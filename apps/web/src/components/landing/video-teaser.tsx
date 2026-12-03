import { SparkMark } from "@bramble/ui/components/sketch/doodles";

import { KidPhoto } from "./kid-photo";

/**
 * The roadmap teaser, told like the reference's "upcoming event" band: a
 * green field, a child mid-shout, and a sunny card carrying
 * the news — story videos are coming. The play button plays nothing yet,
 * on purpose.
 */

export function VideoTeaser() {
    return (
        <section className="mx-auto w-full max-w-6xl px-5 py-6 md:px-8">
            <div className="bg-sage relative grid items-stretch gap-6 overflow-hidden rounded-[2.5rem] p-6 md:grid-cols-[1fr_1.2fr] md:p-8">
                <SparkMark className="absolute bottom-6 left-[44%] hidden size-7 text-white/50 md:block" />

                <KidPhoto
                    src="/kids/kid-1.png"
                    alt="A girl in a cat-print top laughing with her hands up"
                    className="min-h-[220px] self-end"
                    sizes="(max-width: 768px) 80vw, 340px"
                />

                <div className="bg-sun text-ink rounded-[1.75rem] p-7 md:p-9">
                    <span className="hand inline-block rounded-full bg-white/70 px-4 py-1 text-base">
                        On the roadmap
                    </span>
                    <h2 className="mt-3 max-w-md text-3xl leading-tight text-balance md:text-4xl">
                        Their story, as a bedtime video
                    </h2>
                    <p className="mt-3 max-w-md text-sm text-pretty opacity-80">
                        Placeholder copy: today every story becomes a printable
                        PDF. Next, the same pages gently animated and narrated —
                        same hero, same week, now moving.
                    </p>

                    <div className="mt-6 flex items-center gap-4">
                        <span
                            aria-hidden
                            className="flex size-14 shrink-0 items-center justify-center rounded-full bg-white shadow-md"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                className="text-coral ml-0.5 size-6"
                                fill="currentColor"
                                aria-hidden
                            >
                                <path d="M8 5.5v13l11-6.5z" />
                            </svg>
                        </span>
                        <p className="hand text-base">
                            Nothing to play yet — PDFs today, videos tomorrow.
                        </p>
                    </div>
                </div>
            </div>
        </section>
    );
}
