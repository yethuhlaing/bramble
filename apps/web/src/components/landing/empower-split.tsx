import {
    ArrowMark,
    SparkMark,
    TickMark,
} from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { KidPhoto } from "./kid-photo";

/**
 * The "empower" split: chip, big serif claim, copy and a door on the left;
 * on the right a child standing on a sky field with a floating stat card
 * tucked over its corner — the reference's trust moment. Sits on a
 * full-bleed sage wash so the page changes rhythm once between the tiles
 * and pricing. The figures on the card are placeholders.
 */

export function EmpowerSplit() {
    return (
        <section className="bg-sage-soft w-full py-14 md:py-20">
            <div className="mx-auto grid w-full max-w-6xl px-5 md:px-8 items-center gap-10 md:grid-cols-[1.1fr_1fr]">
                <div>
                    <span className="hand bg-paper inline-block border border-current/10 rounded-full px-4 py-1 text-base">
                        Open for every family
                    </span>
                    <h2 className="mt-4 max-w-lg text-4xl leading-tight text-balance md:text-5xl">
                        Raising readers who feel{" "}
                        <span className="text-coral italic">seen</span> and{" "}
                        <span className="text-sage italic">brave</span>
                    </h2>
                    <p className="text-muted-foreground mt-4 max-w-md text-pretty">
                        Placeholder copy: a story where your child is the hero
                        does more than fill a bedtime — it hands them a way
                        through the week they just had.
                    </p>
                    <Link
                        href="/register"
                        className="sketch-btn sketch-btn-solid mt-6"
                    >
                        Get started
                        <ArrowMark className="size-4" />
                    </Link>
                </div>

                {/* The stat card is tucked over the bottom corner of the
                    field on purpose: the cutout runs off the field's bottom
                    edge and the card catches it, which is what stops the
                    crop reading as an accident. */}
                <div className="relative pb-14">
                    <SparkMark className="text-coral ink-rough-soft absolute -top-4 -right-2 size-7" />
                    <KidPhoto
                        src="/kids/kid-8.png"
                        alt="A girl with a backpack holds a book and waves"
                        field="bg-sky-soft inset-x-0 top-[8%] bottom-0 rounded-[2.5rem] rounded-br-[6rem]"
                        className="aspect-[4/4.4]"
                        sizes="(max-width: 768px) 80vw, 420px"
                    />
                    {/* the floating stat card */}
                    <div className="sketch-panel absolute right-0 -bottom-0 left-6 flex items-center justify-around gap-4 px-5 py-4 sm:left-auto sm:min-w-[22rem]">
                        <div className="flex items-center gap-3">
                            <span className="bg-sage-soft text-sage flex size-10 items-center justify-center rounded-full">
                                <TickMark className="size-5" />
                            </span>
                            <div>
                                <p className="font-display text-xl font-bold">
                                    30K+
                                </p>
                                <p className="text-muted-foreground text-xs">
                                    Bedtimes rescued (placeholder)
                                </p>
                            </div>
                        </div>
                        <div className="bg-rule h-10 w-px" />
                        <div className="flex items-center gap-3">
                            <span className="bg-sky-soft text-sky flex size-10 items-center justify-center rounded-full">
                                <SparkMark className="size-5" />
                            </span>
                            <div>
                                <p className="font-display text-xl font-bold">
                                    40+
                                </p>
                                <p className="text-muted-foreground text-xs">
                                    Story themes to pick (placeholder)
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
