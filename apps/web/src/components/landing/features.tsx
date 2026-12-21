import {
    Clapperboard,
    FileDown,
    ImageOff,
    LibraryBig,
    type LucideIcon,
    ShieldCheck,
    UserRound,
} from "lucide-react";

import { Section, SectionTitle } from "./section";

const FEATURES: { Icon: LucideIcon; title: string; body: string }[] = [
    {
        Icon: UserRound,
        title: "Your child, by name",
        body: "Their hair, their glasses, their red wellies. Described once, drawn every time.",
    },
    {
        Icon: FileDown,
        title: "A printable PDF",
        body: "Every book is print-ready. Keep it, print it, read it on the shelf.",
    },
    {
        Icon: Clapperboard,
        title: "A short film",
        body: "The same story, narrated and animated. About four minutes.",
    },
    {
        Icon: ShieldCheck,
        title: "You approve first",
        body: "Every page lands with you before it is ever shown to them.",
    },
    {
        Icon: ImageOff,
        title: "Never a photo",
        body: "A likeness is words, not a picture. Nothing is uploaded or stored.",
    },
    {
        Icon: LibraryBig,
        title: "Kept forever",
        body: "A shelf per child. Every book and film, for as long as you want them.",
    },
];

/** Six things that matter, a sentence each. The first is the one highlight card. */
export function Features() {
    return (
        <Section id="features">
            <SectionTitle
                label="What is included"
                line1="Everything that matters,"
                line2="nothing you have to set up."
            />

            <ul className="mt-14 grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                {FEATURES.map((feature, index) => {
                    const highlight = index === 0;
                    return (
                        <li
                            key={feature.title}
                            className={`flex flex-col gap-5 rounded-2xl p-6 ${
                                highlight
                                    ? "bg-sage-soft"
                                    : "border border-hairline bg-paper"
                            }`}
                        >
                            <div
                                className={`grid size-10 place-items-center rounded-xl ${
                                    highlight
                                        ? "bg-paper/70 text-sage-deep"
                                        : "bg-sage-soft text-sage-deep"
                                }`}
                            >
                                <feature.Icon className="size-6" />
                            </div>
                            <div>
                                <h3 className="type-h3">{feature.title}</h3>
                                <p className="type-small mt-1.5 text-ink-2">
                                    {feature.body}
                                </p>
                            </div>
                        </li>
                    );
                })}
            </ul>
        </Section>
    );
}
