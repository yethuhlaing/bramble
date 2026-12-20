import { Minus, Plus } from "lucide-react";

import { Section, SectionTitle } from "./section";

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
        <Section id="faq">
            <SectionTitle
                label="Before you ask"
                line1="Everything you might"
                line2="want to know."
            />

            <div className="mx-auto mt-14 max-w-3xl">
                {FAQS.map((item) => (
                    <details
                        key={item.q}
                        className="group border-b border-hairline py-5 open:-mx-5 open:rounded-2xl open:border-transparent open:bg-sage-soft open:px-5"
                    >
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                            {item.q}
                            <Plus className="size-4 shrink-0 text-ink-3 group-open:hidden" />
                            <Minus className="hidden size-4 shrink-0 text-sage-deep group-open:block" />
                        </summary>
                        <p className="mt-3 max-w-prose text-ink-2">{item.a}</p>
                    </details>
                ))}
            </div>
        </Section>
    );
}
