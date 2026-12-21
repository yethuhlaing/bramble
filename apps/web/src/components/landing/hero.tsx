import { Button } from "@bramble/ui/components/button";
import { Tag } from "@bramble/ui/components/tag";
import Link from "next/link";

import { HeroBand } from "./hero-band";

/**
 * The opening screen: the promise, two doors, then the band with the
 * conversation in it. Nothing here calls the model; any click on the chat
 * goes to the Home.
 */
export function Hero() {
    return (
        <section className="mx-auto w-full max-w-[1200px] px-5 pt-14 md:px-8">
            <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
                <h1 className="type-display">
                    Bedtime stories,
                    <br />
                    <span className="text-ink-3">written for your child.</span>
                </h1>
                <p className="type-body-lg max-w-xl text-ink-2">
                    Tell Bramble what happened this week. It asks a question or
                    two, then turns it into a picture book and a short film with
                    your child in them by name. You read every page first.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                    <Button size="xl" render={<Link href="/home" />}>
                        Start a story
                    </Button>
                    <Button
                        size="xl"
                        variant="outline"
                        render={<a href="#how" />}
                    >
                        See how it works
                    </Button>
                </div>
                <p className="type-small text-ink-3">
                    First story free · no card needed
                </p>
            </div>

            <div className="mt-10">
                <HeroBand />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <Tag>Ages 2–8</Tag>
                <Tag>Book and film, same night</Tag>
                <Tag>No photos of your child, ever</Tag>
            </div>
        </section>
    );
}
