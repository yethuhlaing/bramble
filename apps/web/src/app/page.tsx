import {
    BookMark,
    SparkMark,
    StarMark,
    TickMark,
} from "@bramble/ui/components/sketch/doodles";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { SiteFooter } from "@/components/chrome/site-footer";
import { Wordmark } from "@/components/chrome/wordmark";
import { ThemeToggle } from "@/components/theme-toggle";
import { WaitlistForm } from "@/components/waitlist-form";

import { auth } from "../services";

/**
 * The pre-launch landing page: its only job is collecting emails.
 *
 * It still links nowhere into the app — no login button, no register button —
 * because the product is in waitlist mode. What changed is the register it is
 * written in. The old page led with a pastel illustration of a storybook
 * scene, which sold the product to the wrong reader: a four-year-old cannot
 * sign up. The page now talks to the parent in ink and pencil, and saves the
 * drawing for the footer, where it signs off.
 *
 * The `#how` and `#safety` sections are real anchors, linked from the footer.
 */

const PROMISES = [
    {
        label: "Written around one child",
        note: "Their name, their people, their week.",
        Mark: StarMark,
    },
    {
        label: "Reviewed before you read it",
        note: "You see every page before they do.",
        Mark: TickMark,
    },
    {
        label: "Never a photograph",
        note: "A likeness is described, never uploaded.",
        Mark: SparkMark,
    },
] as const;

export default async function LandingPage() {
    const session = await auth.api.getSession({ headers: await headers() });

    if (session?.user) {
        redirect("/home");
    }

    return (
        <div className="bg-background flex min-h-svh flex-col">
            <div className="mx-auto flex w-full max-w-4xl items-center px-5 py-6 md:px-8">
                <Wordmark className="text-xl" />
                <div className="ml-auto">
                    <ThemeToggle />
                </div>
            </div>

            <main className="mx-auto w-full max-w-4xl flex-1 px-5 pb-20 md:px-8">
                <section className="pt-10 md:pt-16">
                    <p className="hand text-xl">
                        A bedtime story, written tonight —
                    </p>
                    <h1 className="mt-2 max-w-3xl text-5xl leading-[1.02] text-balance md:text-7xl">
                        The hero already{" "}
                        <span className="scratch-underline">
                            lives in your house
                        </span>
                        .
                    </h1>
                    <p className="text-muted-foreground mt-6 max-w-xl font-serif text-lg text-pretty md:text-xl">
                        Bramble writes a picture book around whatever your child
                        is facing this week — a new school, a new baby, a night
                        of big feelings — with them in it by name.
                    </p>

                    <div className="mt-9 max-w-md">
                        <WaitlistForm />
                        <p className="hand mt-2">
                            We&rsquo;ll write once, when it opens.
                        </p>
                    </div>
                </section>

                <section id="how" className="mt-20 scroll-mt-24">
                    <div className="flex items-baseline gap-4">
                        <h2 className="text-lg tracking-wide uppercase">
                            How it works
                        </h2>
                        <hr className="sketch-rule flex-1" />
                    </div>
                    <ol className="mt-6 grid gap-4 md:grid-cols-3">
                        {[
                            {
                                n: "One",
                                t: "Describe them",
                                d: "Name, age, the dog, the comfort blanket, the words you would rather a story avoided.",
                            },
                            {
                                n: "Two",
                                t: "Pick the night's problem",
                                d: "The dentist. The new baby. The dark. Or just a story about a very good day.",
                            },
                            {
                                n: "Three",
                                t: "Read it first",
                                d: "The whole book lands in your Library. You read it before they ever see a page.",
                            },
                        ].map((step) => (
                            <li key={step.n} className="sketch-panel p-5">
                                <p className="hand text-lg">{step.n}</p>
                                <h3 className="mt-1 text-xl">{step.t}</h3>
                                <p className="text-muted-foreground mt-2 text-sm">
                                    {step.d}
                                </p>
                            </li>
                        ))}
                    </ol>
                </section>

                <section id="safety" className="mt-16 scroll-mt-24">
                    <div className="flex items-baseline gap-4">
                        <h2 className="text-lg tracking-wide uppercase">
                            What we don&rsquo;t do
                        </h2>
                        <hr className="sketch-rule flex-1" />
                    </div>
                    <ul className="mt-6 grid gap-5 sm:grid-cols-3">
                        {PROMISES.map(({ label, note, Mark }) => (
                            <li key={label} className="flex gap-3">
                                <Mark className="text-coral ink-rough-soft mt-0.5 size-6 shrink-0" />
                                <div>
                                    <p className="font-semibold">{label}</p>
                                    <p className="text-muted-foreground mt-0.5 text-sm">
                                        {note}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>

                <p className="text-muted-foreground mt-16 flex items-center gap-2 text-sm">
                    <BookMark className="size-5 shrink-0" />
                    Every book is drawn and written for one child, and belongs
                    to them.
                </p>
            </main>

            <SiteFooter />
        </div>
    );
}
