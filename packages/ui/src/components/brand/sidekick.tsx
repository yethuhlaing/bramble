"use client";

import * as React from "react";

/**
 * Pip, awake.
 *
 * The static <Mascot /> is the fox as a stamp: it holds still and it is fine
 * on a cover or an empty state. This is the same fox with a pulse, for the
 * one place in the signed-in app that is allowed to be alive — the foot of
 * the sidebar, where a parent's eye rests between tasks.
 *
 * Three behaviours, all cheap and all local:
 *   gaze   the pupils lean toward the pointer, a couple of units at most, so
 *          the fox reads as watching the page rather than staring out of it.
 *   blink  every few seconds, 130ms, the eyes become two short arcs.
 *   hop    a click (or Enter/Space) bounces it once and it says a line.
 *
 * Nothing here runs on a timer when the tab is hidden, nothing animates under
 * `prefers-reduced-motion`, and the whole thing is one inline SVG — no
 * dependency, no request, no layout cost beyond its own box.
 *
 * The art is the W1 contract: ink outlines at width 4 on a 200-unit viewBox,
 * flat palette fills, rounded caps. Keep it identical to <Mascot />; the two
 * are meant to be the same animal.
 */

/** Pupil travel, in viewBox units. Past ~3 the eyes read as crossed. */
const GAZE = 2.6;

/** The left and right eye centres, in viewBox units. */
const EYES = [
    { x: 82, y: 82 },
    { x: 118, y: 82 },
] as const;

/**
 * Where the pupils should sit, given the pointer's offset from the face in
 * pixels. Pure, and clamped to a disc so a pointer in the far corner does not
 * push the pupils further than one in the near corner.
 */
export function gazeOffset(
    dx: number,
    dy: number,
    /** Distance at which the gaze is already at full travel. */
    reach = 320,
): { x: number; y: number } {
    const d = Math.hypot(dx, dy);
    if (!Number.isFinite(d) || d < 1) return { x: 0, y: 0 };
    const pull = Math.min(d, reach) / reach;
    return { x: (dx / d) * GAZE * pull, y: (dy / d) * GAZE * pull };
}

export interface SidekickProps extends React.ComponentProps<"div"> {
    /** Lines the fox says when clicked, in order, looping. */
    says?: readonly string[];
    /** Rendered size. The SVG is square. */
    size?: number;
}

export function Sidekick({
    says = [
        "Someone's story is waiting.",
        "I'd start with their name.",
        "Four minutes. One story. Go on.",
    ],
    size = 96,
    className,
    ...rest
}: SidekickProps) {
    const hostRef = React.useRef<HTMLDivElement | null>(null);
    const [gaze, setGaze] = React.useState({ x: 0, y: 0 });
    const [blinking, setBlinking] = React.useState(false);
    const [hop, setHop] = React.useState(0);
    const [line, setLine] = React.useState<string | null>(null);

    // One media query, read once and watched: it gates every behaviour below,
    // so a reduced-motion visitor gets the plain stamp and no timers at all.
    const [still, setStill] = React.useState(true);
    React.useEffect(() => {
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        const read = () => setStill(mq.matches);
        read();
        mq.addEventListener("change", read);
        return () => mq.removeEventListener("change", read);
    }, []);

    // The gaze. Listening on the window (not the fox) is the point: the fox
    // should follow a pointer that never touches it.
    React.useEffect(() => {
        if (still) return;
        const onMove = (e: PointerEvent) => {
            const box = hostRef.current?.getBoundingClientRect();
            if (!box) return;
            setGaze(
                gazeOffset(
                    e.clientX - (box.left + box.width / 2),
                    e.clientY - (box.top + box.height * 0.42),
                ),
            );
        };
        window.addEventListener("pointermove", onMove, { passive: true });
        return () => window.removeEventListener("pointermove", onMove);
    }, [still]);

    // The blink. Irregular on purpose — a metronome blink looks mechanical.
    React.useEffect(() => {
        if (still) return;
        let shut: ReturnType<typeof setTimeout>;
        const tick = () => {
            if (document.hidden) return schedule();
            setBlinking(true);
            shut = setTimeout(() => setBlinking(false), 130);
            schedule();
        };
        let next: ReturnType<typeof setTimeout>;
        const schedule = () => {
            next = setTimeout(tick, 2600 + Math.random() * 4200);
        };
        schedule();
        return () => {
            clearTimeout(next);
            clearTimeout(shut);
        };
    }, [still]);

    const speak = React.useCallback(() => {
        setHop((n) => n + 1);
        setLine(says[hop % says.length] ?? null);
    }, [hop, says]);

    // The line clears itself; it is an aside, not a dialog.
    React.useEffect(() => {
        if (line === null) return;
        const t = setTimeout(() => setLine(null), 2600);
        return () => clearTimeout(t);
    }, [line, hop]);

    return (
        <div
            ref={hostRef}
            className={`relative flex flex-col items-center ${className ?? ""}`}
            {...rest}
        >
            {line ? (
                <p
                    aria-live="polite"
                    className="hand border-ink bg-paper text-foreground pointer-events-none absolute -top-2 left-1/2 z-10 w-max max-w-[11rem] -translate-x-1/2 -translate-y-full rounded-xl border-2 px-3 py-1.5 text-center text-base leading-snug"
                    style={{ boxShadow: "3px 3px 0 0 var(--ink)" }}
                >
                    {line}
                </p>
            ) : null}

            <button
                type="button"
                onClick={speak}
                aria-label="Pip"
                title="Pip"
                className="focus-visible:ring-ring cursor-pointer rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sidebar)]"
            >
                <svg
                    key={hop}
                    viewBox="0 0 200 200"
                    width={size}
                    height={size}
                    role="img"
                    aria-label="Pip the fox cub"
                    fill="none"
                    stroke="var(--ink)"
                    strokeWidth={4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={still || hop === 0 ? undefined : "pip-hop"}
                >
                    {/* tail */}
                    <path
                        d="M140 160 Q186 156 176 114 Q198 158 154 176 Z"
                        fill="var(--coral)"
                    />
                    <path
                        d="M176 114 Q186 134 172 146"
                        fill="var(--cream)"
                        stroke="none"
                    />
                    {/* body */}
                    <ellipse
                        cx="100"
                        cy="140"
                        rx="46"
                        ry="38"
                        fill="var(--coral)"
                    />
                    <ellipse
                        cx="100"
                        cy="148"
                        rx="26"
                        ry="22"
                        fill="var(--cream)"
                        stroke="none"
                    />
                    {/* ears */}
                    <path d="M64 58 L50 16 L94 40 Z" fill="var(--coral)" />
                    <path d="M136 58 L150 16 L106 40 Z" fill="var(--coral)" />
                    <path
                        d="M68 48 L61 28 L83 40 Z"
                        fill="var(--coral-soft)"
                        stroke="none"
                    />
                    <path
                        d="M132 48 L139 28 L117 40 Z"
                        fill="var(--coral-soft)"
                        stroke="none"
                    />
                    {/* head */}
                    <circle cx="100" cy="86" r="46" fill="var(--coral)" />
                    <ellipse
                        cx="100"
                        cy="102"
                        rx="28"
                        ry="20"
                        fill="var(--cream)"
                        stroke="none"
                    />
                    {/* blush */}
                    <circle
                        cx="66"
                        cy="98"
                        r="7"
                        fill="var(--coral-soft)"
                        stroke="none"
                    />
                    <circle
                        cx="134"
                        cy="98"
                        r="7"
                        fill="var(--coral-soft)"
                        stroke="none"
                    />

                    {/* eyes — open they aim at the pointer, shut they are two arcs */}
                    {blinking
                        ? EYES.map((eye) => (
                              <path
                                  key={eye.x}
                                  d={`M${eye.x - 6} ${eye.y} q6 5 12 0`}
                                  strokeWidth={3.5}
                              />
                          ))
                        : EYES.map((eye) => (
                              <g
                                  key={eye.x}
                                  style={{
                                      transform: `translate(${gaze.x}px, ${gaze.y}px)`,
                                      transition: "transform 120ms linear",
                                  }}
                              >
                                  <circle
                                      cx={eye.x}
                                      cy={eye.y}
                                      r={5}
                                      fill="var(--ink)"
                                      stroke="none"
                                  />
                                  <circle
                                      cx={eye.x + 2}
                                      cy={eye.y - 2}
                                      r={1.6}
                                      fill="var(--paper)"
                                      stroke="none"
                                  />
                              </g>
                          ))}

                    {/* nose + smile */}
                    <path
                        d="M95 96 Q100 92 105 96 Q100 102 95 96 Z"
                        fill="var(--ink)"
                    />
                    <path d="M90 108 Q100 116 110 108" />
                    {/* front paws */}
                    <ellipse
                        cx="82"
                        cy="172"
                        rx="12"
                        ry="8"
                        fill="var(--coral)"
                    />
                    <ellipse
                        cx="118"
                        cy="172"
                        rx="12"
                        ry="8"
                        fill="var(--coral)"
                    />
                </svg>
            </button>
        </div>
    );
}

export default Sidekick;
