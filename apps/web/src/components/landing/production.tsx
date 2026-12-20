import { Button } from "@bramble/ui/components/button";
import { StatRing } from "@bramble/ui/components/stat-ring";
import { Dot } from "@bramble/ui/components/tag";
import Link from "next/link";

import { Cutout } from "./cutout";
import { BAND_GRADIENT } from "./hero-band";
import { Section, SectionTitle } from "./section";

const BUILD = [
    ["Plan", 100],
    ["Pages", 100],
    ["Pictures", 62],
    ["Narration", 0],
] as const;

const READY = ["Every page read", "Pictures checked", "Name spelt right"];

/** From the plan to the pages: what is made, and what you check. */
export function Production() {
    return (
        <Section>
            <div
                className="rounded-[28px] px-5 py-14 md:px-12 md:py-20"
                style={{
                    background: `linear-gradient(135deg, var(--sage-mist), oklch(0.995 0.004 90))`,
                }}
            >
                <SectionTitle
                    label="From plan to pages"
                    line1="A plan you can read,"
                    line2="then a book you can hold."
                />

                <div className="mt-14 grid gap-4 md:grid-cols-[1fr_1.1fr_1fr] md:items-end">
                    <div className="flex flex-col gap-4">
                        <Card title="Variations">
                            <div className="grid grid-cols-3 gap-2">
                                {[1, 4, 6].map((n) => (
                                    <div
                                        key={n}
                                        className="relative aspect-square overflow-hidden rounded-xl bg-canvas-deep"
                                    >
                                        <div className="absolute inset-x-[15%] top-2 bottom-0">
                                            <Cutout n={n} sizes="15vw" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </Card>
                        <Card title="Building your book">
                            <ul className="flex flex-col gap-3">
                                {BUILD.map(([stage, done]) => (
                                    <li
                                        key={stage}
                                        className="flex flex-col gap-1.5"
                                    >
                                        <div className="flex justify-between type-small">
                                            <span className="text-ink">
                                                {stage}
                                            </span>
                                            <span className="text-ink-3">
                                                {done}%
                                            </span>
                                        </div>
                                        <div className="h-1.5 overflow-hidden rounded-full bg-canvas-deep">
                                            <div
                                                className="h-full rounded-full bg-sage"
                                                style={{ width: `${done}%` }}
                                            />
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    </div>

                    <div className="relative order-first h-[320px] md:order-none md:h-[460px]">
                        <Cutout n={8} sizes="(min-width: 768px) 35vw, 80vw" />
                    </div>

                    <div className="flex flex-col gap-4">
                        <Card title="Ready to read">
                            <ul className="flex flex-col gap-2.5">
                                {READY.map((line) => (
                                    <li
                                        key={line}
                                        className="flex items-center gap-2.5 text-[14px] text-ink-2"
                                    >
                                        <Dot className="size-2" />
                                        {line}
                                    </li>
                                ))}
                            </ul>
                            <Button
                                variant="outline"
                                size="sm"
                                className="mt-4 self-start"
                                render={<Link href="/home" />}
                            >
                                Open book
                            </Button>
                        </Card>
                        <Card title="Tone">
                            <StatRing
                                value={88}
                                label="%"
                                size="sm"
                                captions={["calm", "match"]}
                                className="mx-auto"
                            />
                        </Card>
                    </div>
                </div>
            </div>
        </Section>
    );
}

function Card({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-4 rounded-2xl border border-hairline bg-paper p-5">
            <h3 className="type-h3">{title}</h3>
            {children}
        </div>
    );
}
