import { Button } from "@bramble/ui/components/button";
import Link from "next/link";

import { Cutout } from "./cutout";
import { BAND_NIGHT_CLASS } from "./hero-band";

/**
 * The last door. No email is collected here; the Home is one click.
 *
 * The page has been a white sheet all the way down, so the close goes to
 * night — lights out, the lamp still on — and the ember button is the one
 * filled accent on the site.
 */
export function CtaBanner() {
    return (
        <section className="mx-auto w-full max-w-[1200px] px-5 pb-[72px] md:px-8 md:pb-[112px]">
            <div
                className={`relative overflow-hidden rounded-[28px] px-6 py-12 md:px-14 md:py-20 ${BAND_NIGHT_CLASS}`}
            >
                <div className="relative z-10 flex max-w-xl flex-col items-start gap-6">
                    <h2 className="type-display text-paper">
                        Start their story.
                    </h2>
                    <p className="type-body-lg text-paper/72">
                        Say what happened this week. Read the book before
                        bedtime.
                    </p>
                    <Button
                        size="xl"
                        variant="ember"
                        render={<Link href="/home" />}
                    >
                        Start a story
                    </Button>
                </div>
                <div className="absolute inset-y-6 right-[4%] hidden w-[26%] drop-shadow-[0_24px_40px_oklch(0_0_0/0.45)] md:block">
                    <Cutout n={4} sizes="25vw" />
                </div>
            </div>
        </section>
    );
}
