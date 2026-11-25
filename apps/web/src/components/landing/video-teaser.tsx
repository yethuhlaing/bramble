import { SparkMark } from "@bramble/ui/components/sketch/doodles";

/**
 * The roadmap teaser: story videos are coming. A dark green band with a
 * big play button that plays nothing yet — on purpose. It plants the next
 * chapter without promising a date.
 */

export function VideoTeaser() {
    return (
        <section className="mx-auto w-full max-w-6xl px-5 py-6 md:px-8">
            <div className="bg-sage relative overflow-hidden rounded-[2.5rem] px-8 py-14 text-center text-white md:px-16">
                <SparkMark className="absolute top-8 left-10 hidden size-8 text-white/50 md:block" />
                <SparkMark className="absolute right-12 bottom-10 hidden size-6 text-white/50 md:block" />

                <span className="hand inline-block rounded-full bg-white/15 px-4 py-1 text-base text-white">
                    On the roadmap
                </span>
                <h2 className="mx-auto mt-4 max-w-xl text-4xl text-balance md:text-5xl">
                    Their story, as a bedtime video
                </h2>
                <p className="mx-auto mt-3 max-w-lg text-pretty text-white/85">
                    Placeholder copy: today every story becomes a printable PDF.
                    Next, the same pages gently animated and narrated — same
                    hero, same week, now moving.
                </p>

                <div className="mt-8 flex justify-center">
                    <span
                        aria-hidden
                        className="flex size-20 items-center justify-center rounded-full bg-white shadow-lg"
                    >
                        <svg
                            viewBox="0 0 24 24"
                            className="text-sage ml-1 size-8"
                            fill="currentColor"
                            aria-hidden
                        >
                            <path d="M8 5.5v13l11-6.5z" />
                        </svg>
                    </span>
                </div>
                <p className="hand mt-3 text-white/80">
                    Nothing to play yet — PDFs today, videos tomorrow.
                </p>
            </div>
        </section>
    );
}
