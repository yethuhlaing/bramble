"use client";

import { Dot, Tag } from "@bramble/ui/components/tag";
import { BookOpen, Film } from "lucide-react";
import Link from "next/link";

import { conversationHref } from "@/components/chrome/nav";
import type { ThreadSummary } from "@/types/stories";

/**
 * Conversations: where you left off.
 *
 * A Conversation is a row with its own address now, which only matters if
 * there is a way back to it. This is that way: the Guardian's own opening
 * line, because that is what they will recognise, the Child it is for, and
 * the time, because at ten o'clock "an hour ago" is the whole of what
 * distinguishes two tellings about the same child. Book and Film together:
 * a telling is not one or the other until the Blueprint.
 *
 * It draws nothing when there is nothing to come back to — an empty "recent"
 * heading on a first run is furniture explaining itself.
 */
export function ThreadList({
    threads,
    withChildName = false,
    title = "Conversations",
    limit = 6,
}: {
    threads: ThreadSummary[];
    /** On a screen that crosses Children, say whose telling this was. */
    withChildName?: boolean;
    title?: string;
    limit?: number;
}) {
    if (threads.length === 0) return null;

    return (
        <section className="flex flex-col gap-3">
            {title ? <h2 className="type-h3 text-ink-2">{title}</h2> : null}
            <ul className="flex flex-col gap-1">
                {threads.slice(0, limit).map((thread) => {
                    const Icon = thread.form === "film" ? Film : BookOpen;
                    return (
                        <li key={thread.id}>
                            <Link
                                href={conversationHref(thread.id)}
                                className="flex items-center gap-3 rounded-xl px-2 py-2 outline-hidden transition-colors hover:bg-canvas-deep focus-visible:ring-2 focus-visible:ring-sage"
                            >
                                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage-soft text-sage-deep">
                                    <Icon className="size-5" />
                                </span>
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="type-h3 truncate">
                                        {thread.title ??
                                            thread.summary ??
                                            "A telling with nothing said yet"}
                                    </span>
                                    <span className="type-small text-ink-3">
                                        {withChildName
                                            ? `${thread.childName} · `
                                            : ""}
                                        {ago(thread.updatedAt)}
                                    </span>
                                </span>
                                {thread.status === "ready" ? (
                                    <Tag>
                                        <Dot />
                                        Ready
                                    </Tag>
                                ) : (
                                    <Tag>Draft</Tag>
                                )}
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

/**
 * How long ago, in the coarsest unit that is still true. A parent choosing
 * between two threads needs "an hour ago" and "yesterday", never a date.
 */
function ago(at: Date | string): string {
    const then = new Date(at).getTime();
    const minutes = Math.max(0, Math.round((Date.now() - then) / 60_000));
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.round(hours / 24);
    return days === 1 ? "yesterday" : `${days}d ago`;
}
