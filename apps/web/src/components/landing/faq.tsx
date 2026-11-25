import { PlusMark } from "@bramble/ui/components/sketch/doodles";

/**
 * The questions a careful parent actually asks, answered with native
 * <details> — no client JS for an accordion. Answers are placeholders.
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
        q: "What exactly do I get — is it a real PDF?",
        a: "Placeholder answer: yes. Every story is a print-ready PDF you can download, keep forever and print at home or at a shop.",
    },
    {
        q: "What ages is Bramble for?",
        a: "Placeholder answer: the sweet spot is roughly 2–8 — picture-book age — but stories adapt to the reading level you choose.",
    },
    {
        q: "Is it a subscription?",
        a: "Placeholder answer: no. The first story is free, and the full storybook is one payment. Nothing renews, nothing recurs.",
    },
] as const;

export function Faq() {
    return (
        <section
            id="faq"
            className="mx-auto w-full max-w-3xl scroll-mt-24 px-5 py-16 md:px-8 md:py-20"
        >
            <div className="text-center">
                <p className="hand text-coral text-xl">Before you ask</p>
                <h2 className="mt-2 text-4xl text-balance md:text-5xl">
                    Questions, answered
                </h2>
            </div>

            <div className="mt-10 space-y-4">
                {FAQS.map((item) => (
                    <details
                        key={item.q}
                        className="sketch-panel group px-6 py-5"
                    >
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                            {item.q}
                            <PlusMark className="text-coral size-5 shrink-0 transition-transform group-open:rotate-45" />
                        </summary>
                        <p className="text-muted-foreground mt-3 text-sm text-pretty">
                            {item.a}
                        </p>
                    </details>
                ))}
            </div>
        </section>
    );
}
