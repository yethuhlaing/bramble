"use client";

import Lenis from "lenis";
import { useEffect } from "react";

/**
 * Lenis, mounted for the landing page only.
 *
 * The marketing page is one long scroll through colour fields, and the
 * native wheel step makes that read as a stack of screenshots. Lenis
 * interpolates the scroll position instead, so the page *glides* past the
 * fields — the same easing the drawn footer animates on.
 *
 * It is deliberately not in the root layout: the signed-in app is full of
 * its own scrollers (the reader, the edit chat, the sidebar) and hijacking
 * the page scroll under them buys nothing and costs a frame budget.
 *
 * Renders nothing. Three things it takes care of beyond the glide:
 *
 *   - `prefers-reduced-motion` is honoured by never constructing Lenis at
 *     all, so the browser keeps its own instant scroll.
 *   - `anchors` routes the nav's #how / #pricing / #faq jumps through the
 *     same easing. No offset is passed: Lenis subtracts the target's own
 *     `scroll-margin-top`, which those sections already carry as
 *     `scroll-mt-24` to clear the sticky top line, and adding an offset
 *     on top of it lands the heading a nav's height too low.
 *   - the drawn footer's "Back to top" is caught here and re-aimed at
 *     Lenis. That button calls `window.scrollTo({ behavior: "smooth" })`,
 *     and a native smooth scroll running alongside Lenis is two
 *     animations writing one scrollTop.
 *
 * On that last point: `window.scrollTo` must NOT be monkey-patched to fix
 * it. Lenis writes *every frame* through `wrapper.scrollTo`, and the
 * wrapper is `window` — a patch that forwards to `lenis.scrollTo` feeds
 * the instance its own output and the page then does not move at all.
 * The click is intercepted instead, in the capture phase, so it is
 * stopped before React's delegated handler on the root container runs.
 */

export function SmoothScroll() {
    useEffect(() => {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            return;
        }

        const lenis = new Lenis({
            autoRaf: true,
            lerp: 0.11,
            anchors: true,
            // A nested scroller (an overflowing panel, a long select)
            // keeps the browser's own scroll rather than fighting this one.
            allowNestedScroll: true,
        });

        const onCaptureClick = (event: MouseEvent) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            // `.dcf-totop` is the drawn footer's own class for the button.
            if (!target.closest(".dcf-totop")) return;
            event.preventDefault();
            event.stopPropagation();
            lenis.scrollTo(0);
        };
        document.addEventListener("click", onCaptureClick, true);

        return () => {
            document.removeEventListener("click", onCaptureClick, true);
            lenis.destroy();
        };
    }, []);

    return null;
}
