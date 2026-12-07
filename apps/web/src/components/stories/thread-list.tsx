"use client";

import type { Route } from "next";
import Link from "next/link";

import type { ThreadSummary } from "@/types/stories";

/**
 * Where you left off.
 *
 * A Conversation is a row with its own address now, which only matters if
 * there is a way back to it. This is that way: the Guardian's own opening
 * line, because that is what they will recognise, and the time, because at
 * ten o'clock "an hour ago" is the whole of what distinguishes two tellings
 * about the same child.
 *
 * It draws nothing when there is nothing to come back to — an empty "recent"
 * heading on a first run is furniture explaining itself.
 */
export function ThreadList({
    threads,
    withChildName = false,
    title = "Pick up where you left off",
}: {
    threads: ThreadSummary[];
    /** On a screen that crosses Children, say whose telling this was. */
    withChildName?: boolean;
    title?: string;
}) {
    if (threads.length === 0) return null;

    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold tracking-tight text-muted-foreground">
                {title}
            </h2>
            <ul className="flex flex-col gap-2">
                {threads.slice(0, 6).map((thread) => (
                    <li key={thread.id}>
                        <Link
                            href={threadHref(thread)}
                            className="sketch-line group flex items-baseline gap-3 rounded-2xl bg-card/60 px-4 py-3 outline-hidden transition duration-base ease-gentle hover:bg-card focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <span className="min-w-0 flex-1 truncate text-base text-ink">
                                {thread.title ??
                                    thread.summary ??
                                    "A telling with nothing said yet"}
                            </span>
                            {withChildName ? (
                                <span className="shrink-0 text-xs text-muted-foreground">
                                    {thread.childName}
                                </span>
                            ) : null}
                            <span className="shrink-0 text-xs text-muted-foreground">
                                {ago(thread.updatedAt)}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** A thread's own address: the door it was opened from (ADR 0013). */
function threadHref(thread: ThreadSummary): Route {
    const door = thread.form === "film" ? "/films/new" : "/stories/new";
    return `${door}/${thread.id}` as Route;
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
