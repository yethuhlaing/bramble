"use client";

import { Composer } from "@bramble/ui/components/composer";
import { Message } from "@bramble/ui/components/message";
import { Dot, Tag } from "@bramble/ui/components/tag";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/**
 * The conversation, shown rather than described. A fixed transcript in
 * the real chat components; the lines rise in once, a beat apart, when
 * the card scrolls into view, and the fourth line is the last. There is
 * no typing simulation and no model behind it: the whole card is a door
 * to the Home.
 */
const LINES = [
    {
        role: "guardian",
        text: "Mila starts a new school on Monday and keeps saying she won’t know anyone.",
    },
    {
        role: "agent",
        text: "That is a big week. Is there one thing she is looking forward to, even a little?",
    },
    {
        role: "guardian",
        text: "The climbing frame. She saw it at the open day.",
    },
    {
        role: "agent",
        text: "Then that is where the story starts. Shall I write it as a short bedtime book?",
    },
] as const;

const STAGGER_MS = 350;

export function HeroChat() {
    const ref = useRef<HTMLDivElement | null>(null);
    const [seen, setSeen] = useState(false);

    useEffect(() => {
        const node = ref.current;
        if (
            !node ||
            typeof IntersectionObserver === "undefined" ||
            window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
            setSeen(true);
            return;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setSeen(true);
                    observer.disconnect();
                }
            },
            { threshold: 0.4 },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    return (
        <div
            ref={ref}
            className="glass relative flex w-[min(560px,88%)] flex-col gap-4 rounded-[22px] p-4"
        >
            <div className="flex items-center justify-between">
                <Tag>Mila · 5</Tag>
                <Tag>
                    <Dot tone="ink" /> Draft
                </Tag>
            </div>

            <div className="flex flex-col gap-3 text-[14px]">
                {LINES.map((line, index) => (
                    <Message
                        key={index}
                        role={line.role}
                        fresh={seen}
                        className={seen ? "" : "opacity-0"}
                        style={{ animationDelay: `${index * STAGGER_MS}ms` }}
                    >
                        {line.text}
                    </Message>
                ))}
            </div>

            <Composer
                value=""
                interactive={false}
                placeholder="Tell Bramble what is going on…"
                rows={1}
            />

            <Link
                href="/home"
                aria-label="Start a story"
                className="absolute inset-0 z-10 rounded-[22px] outline-hidden focus-visible:ring-2 focus-visible:ring-sage"
            />
        </div>
    );
}
