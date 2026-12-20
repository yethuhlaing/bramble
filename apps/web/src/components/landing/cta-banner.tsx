import { Button } from "@bramble/ui/components/button";
import Link from "next/link";

import { Cutout } from "./cutout";
import { BAND_GRADIENT } from "./hero-band";

/** The last door. No email is collected here; the Home is one click. */
export function CtaBanner() {
    return (
        <section className="mx-auto w-full max-w-[1200px] px-5 pb-[72px] md:px-8 md:pb-[112px]">
            <div
                className="relative overflow-hidden rounded-[28px] px-6 py-12 md:px-14 md:py-20"
                style={{ background: BAND_GRADIENT }}
            >
                <div className="relative z-10 flex max-w-xl flex-col items-start gap-6">
                    <h2 className="type-display">Start their story.</h2>
                    <p className="type-body-lg text-ink-2">
                        Say what happened this week. Read the book before
                        bedtime.
                    </p>
                    <Button size="xl" render={<Link href="/home" />}>
                        Start a story
                    </Button>
                </div>
                <div className="absolute inset-y-6 right-[4%] hidden w-[26%] md:block">
                    <Cutout n={4} sizes="25vw" />
                </div>
            </div>
        </section>
    );
}
