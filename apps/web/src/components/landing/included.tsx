import { Button } from "@bramble/ui/components/button";
import {
    BookOpen,
    LibraryBig,
    type LucideIcon,
    MessageSquareText,
    UserRound,
} from "lucide-react";
import Link from "next/link";

import { Cutout } from "./cutout";
import { BAND_GRADIENT } from "./hero-band";
import { Section, SectionTitle } from "./section";

const ROWS: { Icon: LucideIcon; title: string; body: string }[] = [
    {
        Icon: UserRound,
        title: "Your child's profile",
        body: "Described once, in words. Hair, glasses, the red wellies. Never a photo.",
    },
    {
        Icon: MessageSquareText,
        title: "The conversation",
        body: "Say what is going on. It asks a question or two and writes the plan.",
    },
    {
        Icon: BookOpen,
        title: "The book",
        body: "Written and illustrated around them. You approve every page first.",
    },
    {
        Icon: LibraryBig,
        title: "The library",
        body: "Every book kept, on a shelf per child, as a reader and a PDF.",
    },
];

/** The four things you get, and nothing you have to set up. */
export function Included() {
    return (
        <Section>
            <SectionTitle
                line1="Everything you need,"
                line2="nothing you have to set up."
            />

            <div className="mt-14 grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-hairline bg-paper p-6">
                    <ul className="flex flex-col divide-y divide-hairline-2">
                        {ROWS.map((row) => (
                            <li
                                key={row.title}
                                className="flex items-start gap-4 py-5 first:pt-0 last:pb-0"
                            >
                                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage-soft text-sage-deep">
                                    <row.Icon className="size-6" />
                                </div>
                                <div>
                                    <h3 className="type-h3">{row.title}</h3>
                                    <p className="type-small mt-1 text-ink-2">
                                        {row.body}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>

                <div
                    className="relative min-h-[360px] overflow-hidden rounded-[24px]"
                    style={{ background: BAND_GRADIENT }}
                >
                    <div className="absolute inset-x-[20%] top-6 bottom-0">
                        <Cutout n={6} sizes="(min-width: 768px) 40vw, 80vw" />
                    </div>
                    <div className="glass absolute bottom-4 left-4 rounded-full px-4 py-2 type-small font-medium text-ink">
                        Trusted by families, not influencers
                    </div>
                    <Button
                        size="sm"
                        className="absolute right-4 bottom-4"
                        render={<Link href="/home" />}
                    >
                        Start a story
                    </Button>
                </div>
            </div>
        </Section>
    );
}
