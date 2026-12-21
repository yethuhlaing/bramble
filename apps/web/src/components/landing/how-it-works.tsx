import { LabelText } from "@bramble/ui/components/label-text";
import {
    Feather,
    type LucideIcon,
    MessageSquareText,
    ShieldCheck,
} from "lucide-react";

import { Section, SectionTitle } from "./section";

const STEPS: { Icon: LucideIcon; title: string; body: string }[] = [
    {
        Icon: MessageSquareText,
        title: "Say what happened",
        body: "In your own words. It asks one question, sometimes two.",
    },
    {
        Icon: Feather,
        title: "It writes and illustrates",
        body: "A picture book and a short film, with your child in them by name.",
    },
    {
        Icon: ShieldCheck,
        title: "You approve every page",
        body: "Nothing is shown to them before you have read it.",
    },
];

/** Three beats, one line each. Plain sheet; the showcase above did the showing. */
export function HowItWorks() {
    return (
        <Section id="how">
            <SectionTitle
                label="How it works"
                line1="Say what happened,"
                line2="read it tonight."
            />

            <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-8 md:divide-x md:divide-hairline">
                {STEPS.map((step, index) => (
                    <li
                        key={step.title}
                        className="flex flex-col gap-4 md:px-8 md:first:pl-0 md:last:pr-0"
                    >
                        <div className="grid size-10 place-items-center rounded-xl bg-sage-soft text-sage-deep">
                            <step.Icon className="size-6" />
                        </div>
                        <LabelText>Step {index + 1}</LabelText>
                        <h3 className="type-h2">{step.title}</h3>
                        <p className="text-ink-2">{step.body}</p>
                    </li>
                ))}
            </ol>
        </Section>
    );
}
