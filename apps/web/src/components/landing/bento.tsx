import { Button } from "@bramble/ui/components/button";
import { StatRing } from "@bramble/ui/components/stat-ring";
import { Tag } from "@bramble/ui/components/tag";
import Link from "next/link";

import { Cutout } from "./cutout";
import { Section, SectionTitle } from "./section";

/** Five cards: what the conversation finds, and what the book keeps. */
export function Bento() {
    return (
        <Section>
            <SectionTitle
                label="From a chat to a book"
                line1="Ideas become clearer"
                line2="with the right questions."
            />

            <div className="mt-14 grid gap-4 md:grid-cols-12 md:auto-rows-[220px]">
                {/* A: the tall highlight card. */}
                <div className="relative flex min-h-[460px] flex-col overflow-hidden rounded-2xl bg-sage-soft p-6 md:col-span-4 md:row-span-2 md:min-h-0">
                    <h3 className="type-h2 max-w-[12ch]">
                        Understand what makes them, them.
                    </h3>
                    <p className="mt-3 max-w-[28ch] text-ink-2">
                        Not a name dropped into a plot. The things they love,
                        the people around them, the way they say things.
                    </p>
                    <div className="absolute inset-x-0 top-[44%] bottom-16">
                        <Cutout n={7} sizes="(min-width: 768px) 25vw, 80vw" />
                    </div>
                    <div className="relative mt-auto">
                        <Button render={<Link href="/home" />}>
                            Explore Bramble
                        </Button>
                    </div>
                </div>

                {/* B: image with a dark strip at its foot. */}
                <div className="relative h-[260px] overflow-hidden rounded-2xl bg-canvas-deep md:col-span-4 md:h-auto">
                    <div className="absolute inset-x-[15%] top-4 bottom-0">
                        <Cutout n={3} />
                    </div>
                    <div className="glass-dark absolute inset-x-3 bottom-3 rounded-xl px-4 py-3">
                        <h3 className="type-h3">Finds the signal</h3>
                        <p className="type-small text-white/70">
                            Pulls the one thing that matters out of what you
                            said.
                        </p>
                    </div>
                </div>

                {/* C: the stat. */}
                <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-hairline bg-paper p-6 md:col-span-4">
                    <StatRing
                        value={94}
                        label="%"
                        size="sm"
                        captions={["stories approved", "first time"]}
                    />
                    <div className="text-center">
                        <h3 className="type-h3">Built around your child</h3>
                        <p className="type-small text-ink-2">
                            Written from what you said, not from a template.
                        </p>
                    </div>
                </div>

                {/* D: the plan rows. */}
                <div className="flex flex-col gap-4 rounded-2xl border border-hairline bg-paper p-6 md:col-span-4">
                    <h3 className="type-h3">Consistent in every detail</h3>
                    <ul className="flex flex-col divide-y divide-hairline-2">
                        {[
                            ["Tone", "Warm, calm"],
                            ["Length", "8 pages"],
                            ["Reading level", "Early reader"],
                        ].map(([term, value]) => (
                            <li
                                key={term}
                                className="flex items-center justify-between gap-3 py-2.5"
                            >
                                <Tag>{term}</Tag>
                                <span className="text-[14px] text-ink-2">
                                    {value}
                                </span>
                            </li>
                        ))}
                    </ul>
                </div>

                {/* E: image with a floating plan chip. */}
                <div className="relative h-[260px] overflow-hidden rounded-2xl bg-canvas-deep md:col-span-4 md:h-auto">
                    <div className="absolute inset-x-[10%] top-4 bottom-0">
                        <Cutout n={9} />
                    </div>
                    <h3 className="type-h3 absolute top-5 left-5">
                        Turn a worry into a plan
                    </h3>
                    <div className="glass absolute right-3 bottom-3 flex items-center gap-3 rounded-xl px-3 py-2.5">
                        <div>
                            <p className="type-small font-medium text-ink">
                                Tone match
                            </p>
                            <p className="type-small text-ink-2">
                                Gentle, reassuring
                            </p>
                        </div>
                        <Button
                            variant="soft"
                            size="sm"
                            render={<Link href="/home" />}
                        >
                            View plan
                        </Button>
                    </div>
                </div>
            </div>
        </Section>
    );
}
