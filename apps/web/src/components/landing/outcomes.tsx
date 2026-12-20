import { Dot, Tag } from "@bramble/ui/components/tag";
import {
    ArrowUpRight,
    BookOpen,
    Clapperboard,
    FileDown,
    LibraryBig,
    Layers,
    type LucideIcon,
    ScrollText,
} from "lucide-react";

import { Section, SectionTitle } from "./section";

type Outcome = { Icon: LucideIcon; title: string; count: string };

const LEFT: Outcome[] = [
    { Icon: BookOpen, title: "Bedtime book", count: "8–12 pages" },
    { Icon: ScrollText, title: "Short story", count: "One sitting" },
    { Icon: Clapperboard, title: "Film", count: "About four minutes" },
];

const RIGHT: Outcome[] = [
    { Icon: Layers, title: "Series", count: "The same hero, again" },
    { Icon: LibraryBig, title: "Library shelf", count: "Kept forever" },
    { Icon: FileDown, title: "Printable PDF", count: "Print at home" },
];

/** One telling, several things it can become. Counts are copy, not data. */
export function Outcomes() {
    return (
        <Section>
            <SectionTitle
                label="One conversation"
                line1="One chat,"
                line2="many ways to tell it."
            />
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                <Tag>
                    <Dot /> Built from what you said
                </Tag>
                <Tag>
                    <Dot /> Ready tonight
                </Tag>
            </div>

            <div className="mt-14 grid gap-6 md:grid-cols-[1fr_1.2fr_1fr] md:items-center">
                <Column items={LEFT} />
                <Axes />
                <Column items={RIGHT} />
            </div>
        </Section>
    );
}

function Column({ items }: { items: Outcome[] }) {
    return (
        <ul className="flex flex-col divide-y divide-hairline-2">
            {items.map((item) => (
                <li key={item.title} className="flex items-center gap-4 py-4">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage-soft text-sage-deep">
                        <item.Icon className="size-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h3 className="type-h3">{item.title}</h3>
                        <p className="type-small text-ink-3">{item.count}</p>
                    </div>
                    <ArrowUpRight
                        aria-hidden
                        className="size-4 shrink-0 text-ink-3"
                    />
                </li>
            ))}
        </ul>
    );
}

/** Calm to exciting, real to magical, and where tonight's story sits. */
function Axes() {
    return (
        <div className="rounded-[24px] bg-canvas-deep p-6">
            <div className="relative aspect-square">
                <div className="absolute inset-x-0 top-1/2 border-t border-hairline" />
                <div className="absolute inset-y-0 left-1/2 border-l border-hairline" />
                <Axis className="top-0 left-1/2 -translate-x-1/2 -translate-y-1/2">
                    Magical
                </Axis>
                <Axis className="bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2">
                    Real
                </Axis>
                <Axis className="top-1/2 left-0 -translate-x-1/2 -translate-y-1/2">
                    Calm
                </Axis>
                <Axis className="top-1/2 right-0 translate-x-1/2 -translate-y-1/2">
                    Exciting
                </Axis>
                <div className="absolute top-[38%] left-[36%] flex items-center gap-2">
                    <span className="size-3 rounded-full bg-sage ring-4 ring-sage/20" />
                    <span className="type-small font-medium text-ink">
                        Your story
                    </span>
                </div>
            </div>
        </div>
    );
}

function Axis({
    className,
    children,
}: {
    className: string;
    children: string;
}) {
    return <Tag className={`absolute ${className}`}>{children}</Tag>;
}
