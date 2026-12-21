"use client";

import { BrambleMark } from "@bramble/ui/components/brand/logo";
import type { Route } from "next";
import Link from "next/link";
import {
    type CSSProperties,
    type PointerEvent as RPointerEvent,
    useEffect,
    useRef,
    useState,
} from "react";

import { Cutout } from "@/components/landing/cutout";

/**
 * The foot of the public site: a night panel — plum dark with a lamp low
 * behind the pile — holding a loose pile of prints
 * tucked behind the link columns — four kids, tonight's note and a chalk
 * sketch of a page. Point at one and it slides up out of the pile,
 * straightens and leans toward the pointer; let go and it drops back.
 * Lifting the note uncovers a sticker that starts a story.
 *
 * - Cards rise in one after another when the footer scrolls into view.
 * - Click (or tap) a card to pin it up; it stays until another is pinned
 *   or it is clicked again. Keyboard focus lifts cards too.
 * - Entries without a page yet (About, Contact, Privacy, Terms) are text,
 *   not links to a 404.
 *
 * Colours come from the brand tokens; the face is Geist, inherited. This
 * is a dark surface, so its accent is ember, not sage: link hover, focus
 * rings and the chalk highlights. The prints, the note and the sticker are
 * their own light surfaces, and they warm to the ember family too — a mint
 * card on a warm field reads as a foreign object.
 */

type FooterLink = { label: string; href?: Route };

const COLUMNS: { title: string; links: FooterLink[] }[] = [
    {
        title: "Bramble",
        links: [
            { label: "How it works", href: "/#how" as Route },
            { label: "Pricing", href: "/#pricing" as Route },
            { label: "FAQ", href: "/#faq" as Route },
            { label: "Start a story", href: "/home" },
        ],
    },
    {
        title: "Your account",
        links: [
            { label: "Sign in", href: "/login" },
            { label: "Create account", href: "/register" },
            { label: "Library", href: "/library" },
            { label: "Settings", href: "/settings" },
        ],
    },
    {
        title: "Company",
        links: [
            { label: "About" },
            { label: "Contact" },
            { label: "Privacy" },
            { label: "Terms" },
        ],
    },
];

const HEADLINE = ["Lights out soon.", "One more story?"] as const;

const INTRO =
    "Bramble writes and illustrates a picture book around one child: their name, their people, the thing on their mind this week. Tell it what happened, answer a question or two, and read every page before they do.";

const NOTE = ["Tonight's story:", "Maya, her nan", "and the new school.", "Lift me, there's more"];

const TAGLINE = ["Tell it what happened.", "Read every page first.", "Then read it to them."] as const;

/** Which kid from `public/kids`, the print's field, and what the card says. */
const PHOTOS: { n: number; field: string; alt: string }[] = [
    { n: 1, field: "linear-gradient(160deg, var(--ember-mist), var(--ember-soft))", alt: "A toddler in pyjamas, laughing" },
    { n: 2, field: "linear-gradient(160deg, var(--canvas-deep), var(--ember-mist))", alt: "A girl smiling at the camera" },
    { n: 6, field: "linear-gradient(160deg, var(--ember-soft), var(--canvas-deep))", alt: "A boy with his arms crossed, not sold on bedtime yet" },
    { n: 9, field: "linear-gradient(160deg, var(--ember-mist), var(--canvas-deep) 60%, var(--ember-soft))", alt: "A child in a red hat, reading a book" },
];

type CardKind = "photo" | "note" | "sketch";

interface PileCard {
    id: string;
    kind: CardKind;
    /** index into PHOTOS, for photo cards */
    photo?: number;
    /** centre x as a fraction of the stage width, wide and narrow layouts */
    cx: number;
    ncx: number;
    /** top edge above the divider at rest and lifted, in card widths */
    rest: number;
    nrest: number;
    lift: number;
    nlift: number;
    /** rotation at rest and lifted, degrees */
    rr: number;
    lr: number;
    /** sideways drift when lifted, in card widths */
    dx: number;
    z: number;
}

/** Six prints along the divider; each lifts and straightens. */
const PILE: PileCard[] = [
    { id: "toddler", kind: "photo", photo: 0, cx: 0.137, ncx: 0.17, rest: 0.75, nrest: 0.62, lift: 1.56, nlift: 1.45, rr: 3, lr: -3, dx: 0, z: 1 },
    { id: "girl", kind: "photo", photo: 1, cx: 0.268, ncx: 0.31, rest: 0.42, nrest: 0.38, lift: 1.5, nlift: 1.4, rr: -14, lr: -5, dx: 0, z: 2 },
    { id: "note", kind: "note", cx: 0.44, ncx: 0.46, rest: 0.82, nrest: 0.98, lift: 1.52, nlift: 1.55, rr: 3, lr: 4, dx: 0, z: 3 },
    { id: "sketch", kind: "sketch", cx: 0.565, ncx: 0.6, rest: 0.54, nrest: 0.46, lift: 1.72, nlift: 1.5, rr: -3, lr: 5, dx: 0.02, z: 5 },
    { id: "boy", kind: "photo", photo: 2, cx: 0.703, ncx: 0.73, rest: 1.02, nrest: 0.86, lift: 2.0, nlift: 1.62, rr: -4, lr: 5, dx: 0.17, z: 4 },
    { id: "reader", kind: "photo", photo: 3, cx: 0.872, ncx: 0.8, rest: 0.72, nrest: 0.6, lift: 1.55, nlift: 1.45, rr: 9, lr: 13, dx: -0.05, z: 6 },
];

/** Lean toward the pointer while lifted: pointer offset from the card centre (in card widths) to degrees and px. */
function leanFor(offset: number, cw: number) {
    const o = Math.max(-1, Math.min(1, offset));
    return { tilt: o * 2.4, shift: o * cw * 0.035 };
}

/** Clicking the pinned card drops it; any other card takes the pin. */
function nextPin(pinned: number | null, clicked: number): number | null {
    return pinned === clicked ? null : clicked;
}

/* Neutrals here carry the night's plum tilt, so nothing reads as a grey
   card dropped onto a coloured field. Accent on this surface is ember. */
const MUTED = "oklch(0.63 0.016 292)";
const SOFT = "oklch(0.8 0.012 292)";
const CHALK = "oklch(0.93 0.008 292)";
const CHALK_EMBER = "oklch(0.82 0.1 66)";
const BOARD = "oklch(0.24 0.028 292)";

const CSS = `
.sf-root{position:relative;width:100%;display:flex;flex-direction:column;overflow:hidden;isolation:isolate;container-type:inline-size;background:radial-gradient(70% 70% at 16% 74%,oklch(0.64 0.155 46 / .5) 0%,transparent 62%),radial-gradient(50% 60% at 86% 10%,oklch(0.8 0.13 68 / .18) 0%,transparent 70%),var(--night);color:var(--paper);--cw:clamp(118px,17.9cqw,250px)}
.sf-root::before{content:'';position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:.09;mix-blend-mode:soft-light;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
.sf-root *,.sf-root *::before,.sf-root *::after{box-sizing:border-box}
.sf-top{position:relative;flex:1 0 auto;display:flex;flex-direction:column;min-height:calc(var(--cw) * 2.13)}
.sf-copy{position:relative;z-index:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,38%);gap:32px;width:100%;max-width:1200px;margin:0 auto;padding:72px 32px 0}
.sf-h{margin:0;font-weight:500;font-size:clamp(28px,3.4cqw,48px);line-height:1.1;letter-spacing:-0.03em}
.sf-h span{display:block}.sf-h span:last-child{color:${MUTED}}
.sf-p{margin:0;max-width:460px;font-size:clamp(14px,1.3cqw,16px);line-height:1.55;color:${SOFT}}
.sf-stage{position:relative;flex:1 0 auto;min-height:calc(var(--cw) * 1.18);clip-path:inset(-200vh -200vw 0 -200vw);z-index:1}
.sf-card{--cx:var(--wcx);--rest:var(--wrest);--lift:var(--wlift);position:absolute;left:calc(var(--cx) * 100% - var(--cw) / 2);bottom:calc((var(--rest) - 1.6) * var(--cw));width:var(--cw);height:calc(var(--cw) * 1.6);margin:0;padding:0;border:0;background:none;cursor:pointer;z-index:var(--z);transform:translate(0,0) rotate(calc(var(--rr) * 1deg));transition:transform .62s cubic-bezier(.22,.8,.24,1),opacity .5s ease;-webkit-tap-highlight-color:transparent;outline:none}
.sf-root:not(.is-in) .sf-card{transform:translate(0,calc((var(--rest) + .12) * var(--cw))) rotate(calc(var(--rr) * 1deg))}
.sf-root.is-intro .sf-card{transition-duration:.78s;transition-delay:calc(var(--i) * 95ms + 120ms)}
.sf-card.is-up{z-index:30;transform:translate(calc(var(--dx) * var(--cw) + var(--shift,0px)),calc((var(--rest) - var(--lift)) * var(--cw))) rotate(calc(var(--lr) * 1deg + var(--tilt,0deg)))}
.sf-card.is-settling{z-index:20}
.sf-face{position:absolute;inset:0;display:block;padding:calc(var(--cw) * .04);background:var(--paper);border-radius:3px;box-shadow:0 10px 26px -8px oklch(0 0 0 / .65);transition:box-shadow .6s ease}
.sf-card.is-up .sf-face{box-shadow:0 26px 48px -12px oklch(0 0 0 / .8)}
.sf-card:focus-visible .sf-face{outline:2px solid var(--ember);outline-offset:4px}
.sf-print{position:relative;display:block;width:100%;height:100%;overflow:hidden}
.sf-note .sf-face{background:var(--ember-soft);padding:0}
.sf-holes{position:absolute;left:8%;right:8%;top:calc(var(--cw) * .05);display:flex;justify-content:space-between}
.sf-holes i{display:block;width:calc(var(--cw) * .032);height:calc(var(--cw) * .032);border-radius:50%;background:var(--night);opacity:.85}
.sf-hand{position:absolute;left:9%;right:5%;top:calc(var(--cw) * .2);margin:0;transform:rotate(3deg);transform-origin:0 0;font-size:calc(var(--cw) * .066);font-weight:500;letter-spacing:-0.01em;line-height:1.7;color:var(--ink);text-align:left}
.sf-hand span{display:block;white-space:nowrap}
.sf-hand span:last-child{margin-top:.6em;color:var(--ember-deep)}
.sf-sketch .sf-face{background:${BOARD};padding:0}
.sf-sketch .sf-face svg{display:block;width:100%;height:100%;max-width:none}
.sf-sticker{position:absolute;z-index:31;left:calc(var(--cx) * 100% - var(--cw) * .42);width:calc(var(--cw) * .62);height:calc(var(--cw) * .62);bottom:calc(var(--cw) * -.72);display:block;transform:translate(0,0) rotate(-14deg);transition:transform .55s cubic-bezier(.3,1.35,.5,1);--cx:var(--wcx);outline:none;-webkit-tap-highlight-color:transparent}
.sf-sticker.is-up{transform:translate(0,calc(var(--cw) * -.84)) rotate(-6deg);transition-delay:.12s}
.sf-sticker.is-up:hover{transform:translate(0,calc(var(--cw) * -.92)) rotate(4deg);transition-delay:0s}
.sf-sticker svg{display:block;width:100%;height:100%;max-width:none;overflow:visible;filter:drop-shadow(0 6px 10px oklch(0 0 0 / .55))}
.sf-sticker:focus-visible svg{outline:2px solid var(--ember);outline-offset:4px;border-radius:50%}
.sf-bottom{position:relative;z-index:2;background:oklch(0.128 0.012 290);border-top:1px solid oklch(0.8 0.13 68 / .14)}
.sf-grid{display:grid;grid-template-columns:calc(51% - 32px) repeat(3,minmax(0,1fr));column-gap:16px;width:100%;max-width:1200px;margin:0 auto;padding:64px 32px 40px}
.sf-brand{grid-column:1;grid-row:1;display:flex;flex-direction:column;justify-content:space-between;gap:48px;min-height:100%}
.sf-mark{display:inline-flex;width:32px;height:32px;color:var(--paper);outline:none;border-radius:6px}
.sf-mark:focus-visible{outline:2px solid var(--ember);outline-offset:4px}
.sf-mark svg{width:100%;height:100%}
.sf-tag{margin:0;font-weight:500;font-size:clamp(18px,1.86cqw,24px);line-height:1.22;letter-spacing:-0.02em}
.sf-tag span{display:block}.sf-tag span:last-child{color:${MUTED}}
.sf-fine{margin:14px 0 0;font-size:12px;color:${MUTED}}
.sf-col{min-width:0}
.sf-ct{margin:0 0 14px;font-size:12px;line-height:14px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:${MUTED}}
.sf-ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.sf-a{position:relative;display:inline-flex;align-items:center;padding:2px 0;font-size:14.5px;line-height:18px;color:${CHALK};text-decoration:none;outline:none;border-radius:2px;transition:color .3s ease}
.sf-a.is-plain{color:${MUTED}}
.sf-a>b{font-weight:inherit;position:relative}
a.sf-a>b::after{content:'';position:absolute;left:0;right:0;bottom:-2px;height:1px;background:currentColor;transform:scaleX(0);transform-origin:100% 50%;transition:transform .45s cubic-bezier(.22,.8,.24,1)}
a.sf-a:hover{color:var(--ember-glow)}
a.sf-a:hover>b::after,a.sf-a:focus-visible>b::after{transform:scaleX(1);transform-origin:0 50%}
a.sf-a:focus-visible{outline:2px solid var(--ember);outline-offset:3px}
.sf-copy,.sf-col,.sf-brand{transition:opacity .7s ease,transform .7s cubic-bezier(.22,.8,.24,1)}
.sf-col,.sf-brand{transition-delay:calc(var(--i) * 80ms + 250ms)}
.sf-root:not(.is-in) .sf-copy,.sf-root:not(.is-in) .sf-col,.sf-root:not(.is-in) .sf-brand{opacity:0;transform:translateY(14px)}
@container (max-width: 900px){.sf-copy{grid-template-columns:minmax(0,1fr) minmax(0,46%);padding:56px 24px 0}.sf-grid{padding:48px 24px 32px}.sf-ul{gap:3px}.sf-ct{margin-bottom:10px}}
@container (max-width: 759px){.sf-root{--cw:clamp(100px,29cqw,180px)}
.sf-card{--cx:var(--ncx);--rest:var(--nrest);--lift:var(--nlift)}.sf-sticker{--cx:var(--ncx)}
.sf-top{min-height:0}.sf-copy{grid-template-columns:1fr;gap:14px;padding:52px 20px 0}.sf-note{z-index:7}.sf-p{max-width:none}
.sf-stage{min-height:calc(var(--cw) * 1.5)}.sf-hand{font-size:max(9.5px,calc(var(--cw) * .072));line-height:1.55;left:7%;right:3%;top:calc(var(--cw) * .16)}
.sf-grid{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:20px;row-gap:32px;padding:40px 20px 32px}
.sf-brand{grid-column:1 / -1;grid-row:auto;min-height:0;gap:24px;order:9}}
@media (prefers-reduced-motion: reduce){.sf-card,.sf-sticker,.sf-copy,.sf-col,.sf-brand,.sf-a>b::after,.sf-face{transition:none!important}}
`;

/** Chalk on a night board: a picture-book spread, the child's name circled, "a child" struck out. */
function Sketch() {
    return (
        <svg viewBox="0 0 200 320" aria-hidden="true">
            <g fill="none" stroke={CHALK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity=".88">
                <path d="M20 40 L98 46 L98 136 L20 130 Z" />
                <path d="M102 46 L180 40 L180 130 L102 136 Z" />
                <circle cx="42" cy="64" r="8" />
                <path d="M24 118 C44 100 70 100 95 114" />
                <circle cx="66" cy="90" r="5" />
                <path d="M66 95 L66 108 M60 101 L72 101" />
                <path d="M112 62 L168 59 M112 75 L164 73 M112 88 L170 86 M112 101 L150 100" strokeWidth="3" />
                <path d="M100 150 C98 170 102 182 98 198 M90 188 L98 200 L107 189" />
            </g>
            <g fill="none" stroke={CHALK_EMBER} strokeWidth="1.8" strokeLinecap="round" opacity=".8">
                <path d="M56 58 l2 -5 l2 5 l5 1 l-4 3 l1 5 l-4 -3 l-4 3 l1 -5 l-4 -3 Z" />
            </g>
            <ellipse cx="60" cy="236" rx="42" ry="24" fill="none" stroke={CHALK} strokeWidth="2" transform="rotate(-6 60 236)" opacity=".9" />
            <ellipse cx="150" cy="228" rx="36" ry="20" fill="none" stroke={CHALK_EMBER} strokeWidth="2" transform="rotate(4 150 228)" opacity=".85" />
            <path d="M120 214 L180 244 M180 212 L120 244" stroke={CHALK_EMBER} strokeWidth="2.4" strokeLinecap="round" opacity=".85" />
            <g fill={CHALK} style={{ fontFamily: "var(--font-sans)", fontWeight: 500 }}>
                <text x="38" y="242" fontSize="18" transform="rotate(-6 60 236)">Maya</text>
                <text x="128" y="233" fontSize="14" opacity=".7">a child</text>
                <text x="16" y="30" fontSize="12" opacity=".75">p. 3</text>
                <text x="110" y="166" fontSize="12" opacity=".8">her name</text>
                <text x="26" y="294" fontSize="18" transform="rotate(-3 26 294)">read it first →</text>
            </g>
        </svg>
    );
}

/** A die-cut sticker: the three-leaf mark on warm paper, white edge. */
function Sticker() {
    return (
        <svg viewBox="0 0 150 150" aria-hidden="true">
            <circle cx="75" cy="75" r="70" style={{ fill: "var(--paper)" }} />
            <circle cx="75" cy="75" r="60" strokeWidth="3" style={{ fill: "var(--ember-soft)", stroke: "var(--night)" }} />
            <g transform="translate(45 22) scale(2.5)" style={{ fill: "var(--ember-deep)" }}>
                <path d="M13 10.8 C 12.4 6.6 14.6 3 19.2 3 C 19.2 7.8 16.9 10.8 13 10.8 Z" />
                <path d="M13 10.8 C 12.4 6.6 14.6 3 19.2 3 C 19.2 7.8 16.9 10.8 13 10.8 Z" transform="rotate(120 12 12)" />
                <path d="M13 10.8 C 12.4 6.6 14.6 3 19.2 3 C 19.2 7.8 16.9 10.8 13 10.8 Z" transform="rotate(240 12 12)" />
            </g>
            <text
                x="75"
                y="106"
                textAnchor="middle"
                fontSize="14"
                style={{ fill: "var(--night)", fontFamily: "var(--font-sans)", fontWeight: 600, letterSpacing: "-0.01em" }}
            >
                Start a story
            </text>
        </svg>
    );
}

export function SiteFooter() {
    const root = useRef<HTMLElement | null>(null);
    const cards = useRef<(HTMLElement | null)[]>([]);
    const [inView, setInView] = useState(false);
    const [arriving, setArriving] = useState(true);
    const [hover, setHover] = useState<number | null>(null);
    const [focus, setFocus] = useState<number | null>(null);
    const [pinned, setPinned] = useState<number | null>(null);
    const [settling, setSettling] = useState<number[]>([]);
    const timers = useRef(new Map<number, number>());
    const prevUp = useRef(new Set<number>());

    // build in once a fifth of the footer is on screen
    useEffect(() => {
        const el = root.current;
        if (!el) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduce || typeof IntersectionObserver === "undefined") {
            setInView(true);
            setArriving(false);
            return;
        }
        let t = 0;
        const io = new IntersectionObserver(
            (es) => {
                if (es.some((e) => e.isIntersecting)) {
                    setInView(true);
                    io.disconnect();
                    t = window.setTimeout(() => setArriving(false), 1500);
                }
            },
            { threshold: 0.2 },
        );
        io.observe(el);
        return () => {
            io.disconnect();
            window.clearTimeout(t);
        };
    }, []);

    const isUp = (i: number) => inView && (hover === i || focus === i || pinned === i);

    // a card that drops keeps its raised z until it is back in the pile
    const upKey = PILE.map((_, i) => (isUp(i) ? 1 : 0)).join("");
    useEffect(() => {
        const now = new Set<number>();
        PILE.forEach((_, i) => {
            if (upKey[i] === "1") now.add(i);
        });
        prevUp.current.forEach((i) => {
            if (now.has(i)) return;
            setSettling((s) => (s.includes(i) ? s : [...s, i]));
            // the drop's transitionend clears it; with no transition (reduced motion) a timer does
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
            const old = timers.current.get(i);
            if (old) window.clearTimeout(old);
            timers.current.set(
                i,
                window.setTimeout(() => {
                    setSettling((s) => s.filter((x) => x !== i));
                    timers.current.delete(i);
                }, 60),
            );
        });
        now.forEach((i) => {
            const old = timers.current.get(i);
            if (old) window.clearTimeout(old);
            timers.current.delete(i);
            const el = cards.current[i];
            if (el) {
                el.style.setProperty("--tilt", "0deg");
                el.style.setProperty("--shift", "0px");
            }
        });
        if (now.size) setSettling((s) => s.filter((x) => !now.has(x)));
        prevUp.current = now;
    }, [upKey]);

    useEffect(() => {
        const map = timers.current;
        return () => map.forEach((t) => window.clearTimeout(t));
    }, []);

    // the raised card leans toward the pointer (the transition eases it)
    const onMove = (e: RPointerEvent) => {
        if (e.pointerType !== "mouse") return;
        const i = hover ?? pinned;
        if (i == null) return;
        const el = cards.current[i];
        if (!el) return;
        const r = el.getBoundingClientRect();
        const cw = el.offsetWidth;
        const { tilt, shift } = leanFor((e.clientX - (r.left + r.width / 2)) / cw, cw);
        el.style.setProperty("--tilt", `${tilt.toFixed(2)}deg`);
        el.style.setProperty("--shift", `${shift.toFixed(1)}px`);
    };

    const enter = (i: number) => (e: RPointerEvent) => {
        if (e.pointerType === "mouse") setHover(i);
    };
    const leave = (i: number) => (e: RPointerEvent) => {
        if (e.pointerType === "mouse") setHover((h) => (h === i ? null : h));
    };

    const noteIndex = PILE.findIndex((c) => c.kind === "note");
    const noteUp = isUp(noteIndex);
    const rootCls = ["sf-root", inView ? "is-in" : "", inView && arriving ? "is-intro" : ""]
        .filter(Boolean)
        .join(" ");

    return (
        <footer ref={root} className={rootCls} aria-label="Site footer">
            <style>{CSS}</style>

            <div className="sf-top">
                <div className="sf-copy">
                    <h2 className="sf-h">
                        <span>{HEADLINE[0]}</span>
                        <span>{HEADLINE[1]}</span>
                    </h2>
                    <p className="sf-p">{INTRO}</p>
                </div>

                <div className="sf-stage" onPointerMove={onMove}>
                    {PILE.map((c, i) => {
                        const vars = {
                            "--wcx": c.cx,
                            "--ncx": c.ncx,
                            "--wrest": c.rest,
                            "--nrest": c.nrest,
                            "--wlift": c.lift,
                            "--nlift": c.nlift,
                            "--rr": c.rr,
                            "--lr": c.lr,
                            "--dx": c.dx,
                            "--z": c.z,
                            "--i": i,
                        } as CSSProperties;
                        const up = isUp(i);
                        const cls = [
                            "sf-card",
                            `sf-${c.kind}`,
                            up ? "is-up" : "",
                            !up && settling.includes(i) ? "is-settling" : "",
                        ]
                            .filter(Boolean)
                            .join(" ");
                        const ph = c.kind === "photo" ? PHOTOS[c.photo ?? 0] : null;
                        const label =
                            c.kind === "note"
                                ? `Note: ${NOTE.join(" ")}`
                                : c.kind === "sketch"
                                  ? "Chalk sketch of a picture-book page with the child's name circled"
                                  : (ph?.alt ?? "Photo");
                        return (
                            <button
                                key={c.id}
                                type="button"
                                ref={(el) => {
                                    cards.current[i] = el;
                                }}
                                className={cls}
                                style={vars}
                                aria-pressed={pinned === i}
                                aria-label={label}
                                onPointerEnter={enter(i)}
                                onPointerLeave={leave(i)}
                                onFocus={() => setFocus(i)}
                                onBlur={() => setFocus((f) => (f === i ? null : f))}
                                onClick={() => setPinned((p) => nextPin(p, i))}
                                onTransitionEnd={(e) => {
                                    if (
                                        e.target === e.currentTarget &&
                                        e.propertyName === "transform" &&
                                        !e.currentTarget.classList.contains("is-up")
                                    )
                                        setSettling((s) => (s.includes(i) ? s.filter((x) => x !== i) : s));
                                }}
                            >
                                <span className="sf-face">
                                    {ph ? (
                                        <span className="sf-print" style={{ background: ph.field }}>
                                            <Cutout n={ph.n} sizes="250px" className="pt-[12%]" />
                                        </span>
                                    ) : null}
                                    {c.kind === "note" ? (
                                        <>
                                            <span className="sf-holes" aria-hidden="true">
                                                {Array.from({ length: 9 }, (_, k) => (
                                                    <i key={k} />
                                                ))}
                                            </span>
                                            <span className="sf-hand" aria-hidden="true">
                                                {NOTE.map((l) => (
                                                    <span key={l}>{l}</span>
                                                ))}
                                            </span>
                                        </>
                                    ) : null}
                                    {c.kind === "sketch" ? <Sketch /> : null}
                                </span>
                            </button>
                        );
                    })}
                    <Link
                        href="/home"
                        className={`sf-sticker${noteUp ? " is-up" : ""}`}
                        style={{ "--wcx": PILE[noteIndex].cx, "--ncx": PILE[noteIndex].ncx } as CSSProperties}
                        aria-label="Start a story"
                        tabIndex={noteUp ? 0 : -1}
                        onPointerEnter={enter(noteIndex)}
                        onPointerLeave={leave(noteIndex)}
                        onFocus={() => setFocus(noteIndex)}
                        onBlur={() => setFocus((f) => (f === noteIndex ? null : f))}
                    >
                        <Sticker />
                    </Link>
                </div>
            </div>

            <div className="sf-bottom">
                <div className="sf-grid">
                    <div className="sf-brand" style={{ "--i": 0 } as CSSProperties}>
                        <Link className="sf-mark" href="/" aria-label="Bramble, back to the top">
                            <BrambleMark />
                        </Link>
                        <div>
                            <p className="sf-tag">
                                {TAGLINE.map((l) => (
                                    <span key={l}>{l}</span>
                                ))}
                            </p>
                            <p className="sf-fine">© Bramble {new Date().getFullYear()}</p>
                        </div>
                    </div>
                    {COLUMNS.map((col, ci) => (
                        <nav
                            className="sf-col"
                            key={col.title}
                            aria-label={col.title}
                            style={{ "--i": ci + 1 } as CSSProperties}
                        >
                            <p className="sf-ct">{col.title}</p>
                            <ul className="sf-ul">
                                {col.links.map((l) => (
                                    <li key={l.label}>
                                        {l.href ? (
                                            <Link className="sf-a" href={l.href}>
                                                <b>{l.label}</b>
                                            </Link>
                                        ) : (
                                            <span className="sf-a is-plain">
                                                <b>{l.label}</b>
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </nav>
                    ))}
                </div>
            </div>
        </footer>
    );
}

export default SiteFooter;
