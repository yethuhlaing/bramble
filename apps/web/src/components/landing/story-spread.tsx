import { SparkMark, StarMark } from "@bramble/ui/components/sketch/doodles";

import { KidPhoto } from "./kid-photo";

/**
 * The product, shown: an open storybook spread. Left page is the picture
 * (a crayon field with a kid cutout standing in it until real art lands),
 * right page is the story text with the child's name set in coral.
 *
 * Lives in the hero so the first screen answers "what do I actually get?"
 * before a parent reads a word of copy. The `name` is whatever the parent
 * has typed into the hero's field, so the book answers the second
 * question too: "with *my* child in it?" — yes, watch.
 *
 * It is drawn as a book, not a card: two pages meeting at a shaded gutter,
 * sitting straight on the page (the brand sits its cards straight).
 * Everything on the pages is placeholder until a real sample story is
 * wired in.
 */
export function StorySpread({
    name,
    className,
}: {
    /** The child's name as the parent typed it; the sample's name if empty. */
    name?: string;
    className?: string;
}) {
    const who = name?.trim() || "Maya";

    return (
        <div className={`relative ${className ?? ""}`}>
            <StarMark className="text-sun ink-rough-soft absolute -top-5 -left-4 z-20 size-9 -rotate-12 sm:-top-6 sm:-left-6 sm:size-11" />
            <SparkMark className="text-sky ink-rough-soft absolute -right-3 -bottom-4 z-20 size-8 sm:-right-5 sm:-bottom-5 sm:size-10" />

            <div className="sketch-panel relative grid grid-cols-2 overflow-hidden rounded-[1.5rem] p-2 sm:rounded-[2rem] sm:p-3">
                {/* left page: the picture */}
                <div className="bg-sky-soft relative aspect-[4/5] overflow-hidden rounded-l-[1rem] sm:rounded-l-[1.4rem]">
                    <div className="bg-sun absolute top-[10%] left-[14%] size-[22%] rounded-full" />
                    <div className="bg-sage absolute inset-x-0 bottom-0 h-[26%] rounded-t-[50%_40%]" />
                    <div className="absolute inset-x-[8%] top-[14%] bottom-[4%]">
                        <KidPhoto
                            src="/kids/kid-9.png"
                            alt="Illustration placeholder: a toddler in a red beanie laughs over a little red book"
                            preload
                            className="h-full w-full"
                            sizes="(max-width: 640px) 45vw, 400px"
                        />
                    </div>
                    <span className="hand text-ink/60 absolute bottom-2 left-3 text-xs sm:bottom-3 sm:left-4">
                        page 6
                    </span>
                </div>

                {/* right page: the words */}
                <div className="bg-paper relative flex aspect-[4/5] flex-col justify-center rounded-r-[1rem] px-4 pt-4 pb-7 sm:rounded-r-[1.4rem] sm:px-8 md:px-10">
                    <p className="font-story text-[clamp(0.9rem,1.9vw,1.45rem)] leading-snug text-balance">
                        <span className="text-coral font-bold">{who}</span> held
                        the little red book very tight. The dentist&rsquo;s
                        chair was big, and it hummed.
                    </p>
                    <p className="font-story mt-3 text-[clamp(0.9rem,1.9vw,1.45rem)] leading-snug text-balance sm:mt-5">
                        &ldquo;I am a brave explorer,&rdquo;{" "}
                        <span className="text-coral font-bold">{who}</span>{" "}
                        whispered, and the chair whispered back.
                    </p>
                    <span className="hand text-ink/60 absolute right-3 bottom-2 text-xs sm:right-4 sm:bottom-3">
                        page 7
                    </span>
                </div>

                {/* the gutter: a soft shadow where the two pages meet the spine */}
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-y-2 left-1/2 w-10 -translate-x-1/2 bg-gradient-to-r from-transparent via-black/15 to-transparent sm:inset-y-3 sm:w-14"
                />
            </div>

            <p className="bg-cocoa text-cocoa-foreground absolute -bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap shadow-md">
                Sample page · yours is about your own week
            </p>
        </div>
    );
}
