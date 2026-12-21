"use client";

import { cn } from "@bramble/ui/lib/utils";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { SIGNUP_GRANT_CREDITS } from "@/lib/pricing";

import { Section } from "./section";

/**
 * The questions a careful parent actually asks: the title on the left, a
 * plain hairline list on the right. Each row opens on its own; the answer
 * slides down while the plus turns into a cross. Answers are placeholders.
 */
const FAQS = [
    {
        q: "Do you ever use my child's photo?",
        a: "Placeholder answer: never. A likeness is described in words — hair, eyes, glasses, the red wellies — and drawn fresh for every book. No photograph is ever uploaded or stored.",
    },
    {
        q: "Does my child see the story before I do?",
        a: "Placeholder answer: no. Every book lands in your library first, and you read every page before it is ever shown or printed.",
    },
    {
        q: "What exactly do I get?",
        a: "Placeholder answer: two things from one story. A print-ready PDF you can download, keep forever and print at home or at a shop, and a short narrated film of the same book. Both sit on your child's shelf in the library.",
    },
    {
        q: "What ages is Bramble for?",
        a: "Placeholder answer: the sweet spot is roughly 2–8 — picture-book age — but stories adapt to the reading level you choose.",
    },
    {
        q: "Is it a subscription?",
        a: `Placeholder answer: it doesn't have to be. Signing up gives you ${SIGNUP_GRANT_CREDITS} Credits, enough for one Short Book. After that, buy a pack whose Credits last twelve months, or choose a monthly plan you can cancel any time.`,
    },
] as const;

const EASE = "ease-[cubic-bezier(0.22,1,0.36,1)]";

function FaqRow({ q, a }: { q: string; a: string }) {
    const [open, setOpen] = useState(false);
    const id = useId();

    return (
        <div className="border-b border-hairline">
            <h3>
                <button
                    id={`${id}-q`}
                    type="button"
                    aria-expanded={open}
                    aria-controls={`${id}-a`}
                    onClick={() => setOpen((o) => !o)}
                    className="flex w-full items-center justify-between gap-6 py-6 text-left text-[18px] leading-[1.45] text-ink outline-none focus-visible:text-sage-deep md:text-[19px]"
                >
                    {q}
                    <Plus
                        aria-hidden
                        className={cn(
                            "size-5 shrink-0 text-ink transition-transform duration-500",
                            EASE,
                            open && "rotate-45",
                        )}
                    />
                </button>
            </h3>

            <div
                id={`${id}-a`}
                role="region"
                aria-labelledby={`${id}-q`}
                inert={!open}
                className={cn(
                    "grid transition-[grid-template-rows] duration-500 motion-reduce:transition-none",
                    EASE,
                    open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
            >
                <div className="overflow-hidden">
                    <p
                        className={cn(
                            "max-w-prose pr-11 pb-6 text-ink-2 transition-[opacity,translate] duration-500 motion-reduce:transition-none",
                            EASE,
                            open
                                ? "translate-y-0 opacity-100 delay-100"
                                : "-translate-y-2 opacity-0",
                        )}
                    >
                        {a}
                    </p>
                </div>
            </div>
        </div>
    );
}

export function Faq() {
    return (
        <Section id="faq">
            <div className="grid gap-10 md:grid-cols-[1fr_1.15fr] md:gap-16">
                <h2 className="type-display">Common questions</h2>

                <div>
                    <div className="border-t border-hairline">
                        {FAQS.map((item) => (
                            <FaqRow key={item.q} q={item.q} a={item.a} />
                        ))}
                    </div>

                    <p className="mt-10 max-w-prose text-ink-3">
                        Still unsure? The first story is free, and you read
                        every page before your child does.{" "}
                        <Link
                            href="/home"
                            className="text-ink-2 underline underline-offset-4 transition-colors hover:text-sage-deep"
                        >
                            Start a story
                        </Link>
                    </p>
                </div>
            </div>
        </Section>
    );
}
