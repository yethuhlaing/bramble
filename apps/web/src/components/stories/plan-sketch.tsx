"use client";

import { Card } from "@bramble/ui/components/card";

/**
 * The wait before the Blueprint (E17.5).
 *
 * Writing the plan takes a few seconds and the screen used to spend them on
 * one line of text, which reads as a stall rather than as work. What is
 * drawn instead is the Blueprint itself, as placeholders: the same panel,
 * the same rows, in the same order, with the values still to be filled in.
 * A Guardian learns the shape of the screen they are about to read, and the
 * moment the real plan lands nothing on the page jumps.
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
        <Card className="gap-0 divide-y divide-hairline-2 py-1" aria-hidden>
            {ROWS.map((row, index) => (
                <div
                    key={row.term}
                    className="rise flex flex-col gap-2 py-4 sm:flex-row sm:gap-6"
                    style={{ animationDelay: `${index * 90}ms` }}
                >
                    <span className="w-32 shrink-0 text-[12px] leading-4 font-medium tracking-[0.08em] text-ink-3 uppercase">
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
                className="rise flex flex-col gap-2 py-4 sm:flex-row sm:gap-6"
                style={{ animationDelay: `${ROWS.length * 90}ms` }}
            >
                <span className="w-32 shrink-0 text-[12px] leading-4 font-medium tracking-[0.08em] text-ink-3 uppercase">
                    The arc
                </span>
                <ol className="flex flex-1 flex-col gap-3">
                    {Array.from({ length: BEATS }, (_, beat) => (
                        <li key={beat} className="flex items-start gap-3">
                            <span className="breathe w-5 shrink-0 text-right text-[13px] text-ink-3">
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
        </Card>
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
            className={`shimmer block h-3 rounded-full ${
                faint ? "bg-hairline-2" : "bg-canvas-deep"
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
