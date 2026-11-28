"use client";

import { Mascot } from "@bramble/ui/components/brand/mascot";

/**
 * The wait before the Blueprint (E17.5).
 *
 * Writing the plan takes a few seconds and the screen used to spend them on
 * one line of text, which reads as a stall rather than as work. What is
 * drawn instead is the Blueprint itself, in pencil: the same panel, the same
 * rows, in the same order, with the values still to be filled in. A Guardian
 * learns the shape of the screen they are about to read, and the moment the
 * real plan lands nothing on the page jumps.
 *
 * No percentage and no bar: there is no progress to report — `story.blueprint`
 * is one request — and a bar over a single request is a lie with a timer
 * behind it. The shimmer says "being worked on" and nothing more.
 */

/** The rows of the real Blueprint, in the order it draws them. */
const ROWS: { term: string; lines: string[] }[] = [
    { term: "The story", lines: ["62%", "38%"] },
    { term: "What it's about", lines: ["92%", "54%"] },
    { term: "Who's in it", lines: ["46%"] },
];

const BEATS = 5;

export function PlanSketch() {
    return (
        <div className="flex flex-col gap-6" aria-hidden>
            <div className="sketch-panel divide-rule flex flex-col divide-y divide-dashed">
                {ROWS.map((row, index) => (
                    <div
                        key={row.term}
                        className="ink-rise flex flex-col gap-2 px-5 py-4 sm:flex-row sm:gap-6"
                        style={{ animationDelay: `${index * 90}ms` }}
                    >
                        <span className="w-36 shrink-0 text-sm font-semibold text-muted-foreground">
                            {row.term}
                        </span>
                        <span className="flex flex-1 flex-col gap-2">
                            {row.lines.map((width, line) => (
                                <Bar
                                    key={line}
                                    width={width}
                                    delay={index * 160 + line * 110}
                                />
                            ))}
                        </span>
                    </div>
                ))}

                <div
                    className="ink-rise flex flex-col gap-2 px-5 py-4 sm:flex-row sm:gap-6"
                    style={{ animationDelay: `${ROWS.length * 90}ms` }}
                >
                    <span className="w-36 shrink-0 text-sm font-semibold text-muted-foreground">
                        The arc
                    </span>
                    <ol className="flex flex-1 flex-col gap-3">
                        {Array.from({ length: BEATS }, (_, beat) => (
                            <li key={beat} className="flex items-start gap-3">
                                <span className="ink-breathe w-5 shrink-0 text-right text-sm font-bold text-coral">
                                    {beat + 1}
                                </span>
                                <span className="flex flex-1 flex-col gap-1.5">
                                    <Bar
                                        width={`${52 - beat * 4}%`}
                                        delay={400 + beat * 130}
                                    />
                                    <Bar
                                        width={`${88 - beat * 6}%`}
                                        delay={460 + beat * 130}
                                        faint
                                    />
                                </span>
                            </li>
                        ))}
                    </ol>
                </div>
            </div>
        </div>
    );
}

/** One line of writing that has not arrived yet. */
function Bar({
    width,
    delay,
    faint,
}: {
    width: string;
    delay: number;
    faint?: boolean;
}) {
    return (
        <span
            className={`ink-shimmer block h-3 rounded-full ${
                faint ? "bg-ink/6" : "bg-ink/10"
            }`}
            style={
                {
                    width,
                    "--shimmer-delay": `${delay}ms`,
                } as React.CSSProperties
            }
        />
    );
}

/** Pip at the desk, for the heading of a waiting screen. */
export function PipAtWork({ className }: { className?: string }) {
    return (
        <Mascot
            aria-hidden
            role={undefined}
            aria-label={undefined}
            className={className}
        />
    );
}
