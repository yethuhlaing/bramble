import { LabelText } from "@bramble/ui/components/label-text";
import {
    BookOpen,
    CircleHelp,
    Feather,
    LayoutTemplate,
    type LucideIcon,
    MessageSquareText,
    PenLine,
    ShieldCheck,
    UserRound,
} from "lucide-react";

import { BAND_GRADIENT } from "./hero-band";
import { Section, SectionTitle } from "./section";

type Step = { Icon: LucideIcon; title: string; body: string };

const GENERIC: Step[] = [
    {
        Icon: LayoutTemplate,
        title: "Pick a template",
        body: "A shelf of plots that were written before your child was born.",
    },
    {
        Icon: PenLine,
        title: "Fill in a name",
        body: "The one word that changes. Everything around it stays generic.",
    },
    {
        Icon: UserRound,
        title: "Get a story about nobody",
        body: "The right name on a child who is not yours.",
    },
    {
        Icon: BookOpen,
        title: "Read it once",
        body: "It does not know what this week was about, so neither does the book.",
    },
];

const BRAMBLE: Step[] = [
    {
        Icon: MessageSquareText,
        title: "Say what happened",
        body: "In your own words, the way you would tell a friend.",
    },
    {
        Icon: CircleHelp,
        title: "It asks one question",
        body: "Sometimes two. Enough to find the thing that matters.",
    },
    {
        Icon: Feather,
        title: "The book is written around them",
        body: "Their name, their people, the worry they actually have.",
    },
    {
        Icon: ShieldCheck,
        title: "You approve every page",
        body: "Nothing is shown to a child before you have read it.",
    },
];

/** Without and with: the same four beats, one about nobody, one about them. */
export function Comparison() {
    return (
        <Section id="how">
            <SectionTitle
                label="How it works"
                line1="Your week,"
                line2="turned into their story."
                sub="Most story apps start from a plot. Bramble starts from what you say."
            />

            <div className="mt-14 flex flex-col gap-4">
                <Panel title="A generic story app" steps={GENERIC} />
                <Panel title="Bramble" steps={BRAMBLE} dark />
            </div>
        </Section>
    );
}

function Panel({
    title,
    steps,
    dark = false,
}: {
    title: string;
    steps: Step[];
    dark?: boolean;
}) {
    return (
        <div
            className={`relative overflow-hidden rounded-[24px] p-6 md:p-8 ${
                dark ? "bg-ink text-white" : "bg-canvas-deep"
            }`}
        >
            {dark ? (
                <div
                    aria-hidden
                    className="absolute inset-0 opacity-[0.18]"
                    style={{ background: BAND_GRADIENT }}
                />
            ) : null}
            <div className="relative">
                <h3 className="type-h3">{title}</h3>
                <ol className="mt-6 grid gap-6 md:grid-cols-4">
                    {steps.map((step, index) => (
                        <li key={step.title} className="flex flex-col gap-3">
                            <div
                                className={`grid size-10 place-items-center rounded-xl ${
                                    dark
                                        ? "bg-white/10 text-white"
                                        : "bg-sage-soft text-sage-deep"
                                }`}
                            >
                                <step.Icon className="size-6" />
                            </div>
                            <LabelText
                                className={dark ? "text-white/50" : undefined}
                            >
                                Step {index + 1}
                            </LabelText>
                            <h4 className="type-h3">{step.title}</h4>
                            <p
                                className={`type-small ${
                                    dark ? "text-white/70" : "text-ink-2"
                                }`}
                            >
                                {step.body}
                            </p>
                        </li>
                    ))}
                </ol>
            </div>
        </div>
    );
}
