"use client";

import { BrambleLogo, BrambleMark } from "@bramble/ui/components/brand/logo";
import { Button } from "@bramble/ui/components/button";
import {
    Card,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@bramble/ui/components/card";
import { Checkbox } from "@bramble/ui/components/checkbox";
import { Composer } from "@bramble/ui/components/composer";
import { Empty } from "@bramble/ui/components/empty";
import { Input } from "@bramble/ui/components/input";
import { LabelText } from "@bramble/ui/components/label-text";
import { Message } from "@bramble/ui/components/message";
import { Skeleton } from "@bramble/ui/components/skeleton";
import { StatRing } from "@bramble/ui/components/stat-ring";
import { Dot, Tag } from "@bramble/ui/components/tag";
import { Textarea } from "@bramble/ui/components/textarea";
import { BookOpen, Plus } from "lucide-react";
import { useState } from "react";

/**
 * The component gallery: every token and primitive on one screen, so the
 * rebrand can be reviewed in one scroll. Not linked from anywhere.
 */
export default function DesignPage() {
    const [draft, setDraft] = useState("");

    return (
        <main className="mx-auto max-w-6xl px-5 py-12 md:px-8">
            <LabelText>Design</LabelText>
            <h1 className="mt-2 text-[44px] leading-[48px] tracking-[-0.025em]">
                Bramble,
                <br />
                <span className="text-ink-3">piece by piece.</span>
            </h1>

            <Section title="Logo">
                <div className="flex flex-wrap items-center gap-10">
                    <BrambleLogo />
                    <BrambleMark className="size-7" />
                    <BrambleMark className="size-10" />
                    <BrambleMark className="size-4" />
                    <BrambleMark className="size-10 text-sage" />
                </div>
            </Section>

            <Section title="Colour">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                    {[
                        "paper",
                        "canvas",
                        "canvas-deep",
                        "hairline",
                        "ink",
                        "ink-2",
                        "ink-3",
                        "sage",
                        "sage-deep",
                        "sage-soft",
                        "sage-mist",
                        "danger",
                        "danger-soft",
                        "warn",
                        "warn-soft",
                    ].map((name) => (
                        <div key={name} className="flex flex-col gap-1.5">
                            <div
                                className="aspect-[4/3] rounded-xl border border-hairline"
                                style={{ background: `var(--${name})` }}
                            />
                            <span className="text-[13px] text-ink-2">
                                {name}
                            </span>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="Type">
                <div className="flex flex-col gap-6">
                    <p className="text-[64px] leading-[68px] tracking-[-0.03em]">
                        Display 64
                    </p>
                    <h1 className="text-[44px] leading-[48px] tracking-[-0.025em]">
                        Heading one 44
                    </h1>
                    <h2 className="text-[28px] leading-[34px]">
                        Heading two 28
                    </h2>
                    <h3 className="text-[18px] leading-[26px]">
                        Heading three 18
                    </h3>
                    <p className="text-[18px] leading-7 text-ink-2">
                        Body large 18. Tell Bramble what happened this week.
                    </p>
                    <p>Body 15. The default app text, and the chat.</p>
                    <p className="text-[13px] leading-5 text-ink-3">
                        Small 13. Captions and meta.
                    </p>
                    <LabelText>Label 12</LabelText>
                </div>
            </Section>

            <Section title="Button">
                <div className="flex flex-col gap-4">
                    {(["sm", "md", "lg", "xl"] as const).map((size) => (
                        <div
                            key={size}
                            className="flex flex-wrap items-center gap-3"
                        >
                            <Button size={size}>Primary</Button>
                            <Button size={size} variant="outline">
                                Outline
                            </Button>
                            <Button size={size} variant="ghost">
                                Ghost
                            </Button>
                            <Button size={size} variant="soft">
                                Soft
                            </Button>
                            <Button size={size} variant="danger">
                                Danger
                            </Button>
                            <Button size={size} variant="link">
                                Link
                            </Button>
                            <Button size={size} disabled>
                                Disabled
                            </Button>
                        </div>
                    ))}
                    <div className="flex items-center gap-3">
                        <Button size="icon" aria-label="Add">
                            <Plus />
                        </Button>
                        <Button
                            size="icon-sm"
                            variant="outline"
                            aria-label="Add"
                        >
                            <Plus />
                        </Button>
                    </div>
                </div>
            </Section>

            <Section title="Input">
                <div className="flex max-w-md flex-col gap-3">
                    <Input placeholder="Your email" />
                    <Input placeholder="Wrong" aria-invalid />
                    <Textarea placeholder="A few lines…" />
                    <label className="flex items-center gap-2 text-[14px]">
                        <Checkbox defaultChecked /> Remember me
                    </label>
                </div>
            </Section>

            <Section title="Card">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {(["paper", "canvas", "sage", "dark"] as const).map(
                        (tone) => (
                            <Card key={tone} tone={tone}>
                                <CardHeader>
                                    <CardTitle>{tone}</CardTitle>
                                    <CardDescription
                                        className={
                                            tone === "dark"
                                                ? "text-white/70"
                                                : undefined
                                        }
                                    >
                                        A card laid on the page.
                                    </CardDescription>
                                </CardHeader>
                            </Card>
                        ),
                    )}
                </div>
            </Section>

            <Section title="Tag">
                <div className="flex flex-wrap items-center gap-2">
                    <Tag>How it works</Tag>
                    <Tag>
                        <Dot /> Ready
                    </Tag>
                    <Tag>
                        <Dot tone="ink" /> Draft
                    </Tag>
                    <Tag>
                        <Dot tone="warn" /> Generating
                    </Tag>
                    <Tag selected>Mila · 5</Tag>
                </div>
            </Section>

            <Section title="Stat ring">
                <div className="flex flex-wrap items-end gap-10">
                    <StatRing
                        value={94}
                        label="%"
                        captions={["approved", "first time"]}
                    />
                    <StatRing value={7} size="sm" captions={["read", "this month"]} />
                </div>
            </Section>

            <Section title="Message">
                <div className="flex max-w-2xl flex-col gap-5">
                    <Message role="guardian" time="21:04">
                        Mila starts a new school on Monday and keeps saying she
                        won&rsquo;t know anyone.
                    </Message>
                    <Message role="agent" time="21:04">
                        That is a big week. Is there one thing she is looking
                        forward to, even a little?
                    </Message>
                    <Message role="agent" streaming>
                        Then that is where the story starts
                    </Message>
                </div>
            </Section>

            <Section title="Composer">
                <div className="flex max-w-2xl flex-col gap-6">
                    <Composer
                        value={draft}
                        onChange={setDraft}
                        placeholder="Tell Bramble what is going on…"
                        chips={
                            <>
                                <Tag selected>Mila · 5</Tag>
                                <Tag>Theo · 3</Tag>
                            </>
                        }
                        tools={
                            <Button size="sm" variant="ghost">
                                Templates
                            </Button>
                        }
                    />
                    <Composer
                        value=""
                        interactive={false}
                        placeholder="Static, as the hero shows it"
                    />
                </div>
            </Section>

            <Section title="Empty and skeleton">
                <div className="grid gap-4 md:grid-cols-2">
                    <Empty
                        icon={<BookOpen />}
                        title="No books yet"
                        action={<Button variant="outline">Start a story</Button>}
                    >
                        The first one takes about four minutes.
                    </Empty>
                    <div className="flex flex-col gap-3">
                        <Skeleton className="h-6 w-2/3" />
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-5/6" />
                        <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
                    </div>
                </div>
            </Section>
        </main>
    );
}

function Section({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    return (
        <section className="mt-16">
            <div className="mb-6 flex items-baseline gap-4">
                <h2 className="text-[28px] leading-[34px]">{title}</h2>
                <hr className="flex-1 border-hairline" />
            </div>
            {children}
        </section>
    );
}
