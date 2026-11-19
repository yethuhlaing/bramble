import { HeroScene } from "@bramble/ui/components/brand/hero-scene";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { WaitlistForm } from "@/components/waitlist-form";

import { auth } from "../services";

/**
 * W2 — the pre-launch landing page: one viewport whose only job is collecting
 * emails. Nothing here links to the signed-in app: no login button, no
 * register button, no nav. W3 removed the global `Header` outright rather
 * than keeping its "hide myself on `/`" special case: the Home scene is the
 * app's navigation, so there is no shared chrome left to hide.
 */

/**
 * Three tiny glyphs in W1's style contract: ink outline, stroke 4 on a
 * 48-unit viewBox scaled down, flat pastel fill. Decorative — the label
 * beside each one carries the meaning.
 */
const PROMISES = [
    {
        label: "personalised for them",
        fill: "var(--coral-soft)",
        // A star.
        d: "M24 6 29 18 42 19 32 28 35 41 24 34 13 41 16 28 6 19 19 18Z",
    },
    {
        label: "clinically reviewed",
        fill: "var(--sage-soft)",
        // A shield.
        d: "M24 5 41 11V24C41 34 33 41 24 44 15 41 7 34 7 24V11Z",
    },
    {
        label: "their own character",
        fill: "var(--sky-soft)",
        // A heart.
        d: "M24 41C10 32 6 25 6 18A10 10 0 0 1 24 12 10 10 0 0 1 42 18C42 25 38 32 24 41Z",
    },
] as const;

export default async function LandingPage() {
    const session = await auth.api.getSession({ headers: await headers() });

    if (session?.user) {
        redirect("/home");
    }

    // h-svh, not h-full: the root layout no longer sizes a grid row around
    // the page now that the shared Header is gone.
    return (
        <main className="flex h-svh flex-col items-center justify-center gap-5 overflow-hidden px-4 py-6">
            <HeroScene
                aria-hidden="true"
                className="min-h-0 w-full max-w-md shrink sm:max-w-lg"
            />

            <div className="flex w-full max-w-xl flex-col items-center gap-3 text-center">
                <h1 className="text-balance text-3xl leading-tight sm:text-4xl">
                    Stories where your child is the hero
                </h1>
                <p className="text-pretty text-base text-muted-foreground sm:text-lg">
                    A picture book made for whatever they&rsquo;re facing this
                    week — a new school, a new baby, a night of big feelings.
                </p>

                <div className="mt-2 w-full">
                    <WaitlistForm />
                </div>

                <ul className="mt-1 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
                    {PROMISES.map(({ label, fill, d }) => (
                        <li key={label} className="flex items-center gap-2">
                            <svg
                                aria-hidden="true"
                                viewBox="0 0 48 48"
                                className="size-5 shrink-0"
                                fill={fill}
                                stroke="var(--ink)"
                                strokeWidth={4}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d={d} />
                            </svg>
                            {label}
                        </li>
                    ))}
                </ul>
            </div>
        </main>
    );
}
