import { SparkMark, StarMark } from "@bramble/ui/components/sketch/doodles";

import { KidPhoto } from "./kid-photo";

/**
 * The product, shown: an open storybook spread. Left page is the picture
 * (a crayon field with a kid cutout standing in it until real art lands),
 * right page is the story text with the child's name set in coral.
 *
 * Lives in the hero so the first screen answers "what do I actually get?"
 * before a parent reads a word of copy. Everything on the pages is
 * placeholder until a real sample story is wired in.
 */
export function StorySpread({ className }: { className?: string }) {
    return (
        <div className={`relative ${className ?? ""}`}>
            <StarMark className="text-sun ink-rough-soft absolute -top-5 -left-4 z-20 size-9 -rotate-12" />
            <SparkMark className="text-sky ink-rough-soft absolute -right-3 -bottom-4 z-20 size-8" />

            <div className="sketch-panel grid rotate-1 grid-cols-2 overflow-hidden rounded-[1.5rem] p-2 sm:p-3">
                {/* left page: the picture */}
                <div className="bg-sky-soft relative aspect-[4/5] overflow-hidden rounded-l-[1rem] border-r border-dashed border-current/15">
                    <div className="bg-sun absolute top-[10%] left-[14%] size-[22%] rounded-full" />
                    <div className="bg-sage absolute inset-x-0 bottom-0 h-[26%] rounded-t-[50%_40%]" />
                    <div className="absolute inset-x-[8%] top-[14%] bottom-[4%]">
                        <KidPhoto
                            src="/kids/kid-9.png"
                            alt="Illustration placeholder: a toddler in a red beanie laughs over a little red book"
                            preload
                            className="h-full w-full"
                            sizes="(max-width: 640px) 40vw, 260px"
                        />
                    </div>
                    <span className="hand text-ink/60 absolute bottom-2 left-3 text-xs">
                        page 6
                    </span>
                </div>

                {/* right page: the words */}
                <div className="bg-paper relative flex aspect-[4/5] flex-col justify-center rounded-r-[1rem] px-4 pt-4 pb-7 sm:px-6">
                    <p className="font-story text-[clamp(0.9rem,1.7vw,1.1rem)] leading-snug text-balance">
                        <span className="text-coral">Maya</span> held the little
                        red book very tight. The dentist&rsquo;s chair was big,
                        and it hummed.
                    </p>
                    <p className="font-story mt-3 text-[clamp(0.9rem,1.7vw,1.1rem)] leading-snug text-balance">
                        &ldquo;I am a brave explorer,&rdquo; she whispered, and
                        the chair whispered back.
                    </p>
                    <span className="hand text-ink/60 absolute right-3 bottom-2 text-xs">
                        page 7
                    </span>
                </div>
            </div>

            <p className="bg-cocoa text-cocoa-foreground absolute -bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs font-bold whitespace-nowrap shadow-md">
                Placeholder sample · a real story from your week
            </p>
        </div>
    );
}
