import { MoonMark, SunMark } from "@bramble/ui/components/sketch/doodles";

import { HeroStory } from "./hero-story";

/**
 * The opening screen. The product *is* the hero: a short promise, one
 * field, one door, and then the open book, wide, so the first screen
 * shows what a parent gets rather than describing it.
 *
 * The one trick: the field takes a child's name and the headline and the
 * book rewrite live (<HeroStory/>). Everything else is kept quiet so the
 * name is the only thing that moves — a single coral accent, one solid
 * button, cards sitting straight.
 *
 * It is not pinned to one screen. The book is deliberately tall enough to
 * dip below the fold on a laptop: a page cut mid-book is an invitation to
 * scroll, which is what the rest of the page is for.
 */
export function Hero() {
    return (
        <section className="relative mx-auto w-full max-w-6xl overflow-x-clip px-5 pt-10 pb-20 md:px-8 lg:pt-14 lg:pb-24">
            <SunMark className="text-sun ink-rough-soft absolute top-16 left-[3%] hidden size-10 rotate-12 xl:block" />
            <MoonMark className="text-sage ink-rough-soft absolute top-10 right-[3%] hidden size-8 -rotate-12 xl:block" />

            <HeroStory />
        </section>
    );
}
