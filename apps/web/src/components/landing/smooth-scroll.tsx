"use client";

import Lenis from "lenis";
import { useEffect } from "react";

/**
 * Lenis, mounted for the landing page only.
 *
 * The marketing page is one long scroll through bands, and the native
 * wheel step makes that read as a stack of screenshots. Lenis interpolates
 * the scroll position instead, so the page glides past them.
 *
 * It is deliberately not in the root layout: the signed-in app is full of
 * its own scrollers (the reader, the edit chat, the sidebar) and hijacking
 * the page scroll under them buys nothing and costs a frame budget.
 *
 * Renders nothing. Two things it takes care of beyond the glide:
 *
 *   - `prefers-reduced-motion` is honoured by never constructing Lenis at
 *     all, so the browser keeps its own instant scroll.
 *   - `anchors` routes the nav's #how / #pricing / #faq jumps through the
 *     same easing. No offset is passed: Lenis subtracts the target's own
 *     `scroll-margin-top`, which those sections already carry as
 *     `scroll-mt-20` to clear the sticky top line, and adding an offset
 *     on top of it lands the heading a nav's height too low.
 *
 * `window.scrollTo` must NOT be monkey-patched. Lenis writes every frame
 * through `wrapper.scrollTo`, and the wrapper is `window` — a patch that
 * forwards to `lenis.scrollTo` feeds the instance its own output and the
 * page then does not move at all.
 */

export function SmoothScroll() {
    useEffect(() => {
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            return;
        }

        const lenis = new Lenis({
            autoRaf: true,
            // Low lerp + a damped wheel: the page trails the hand and
            // settles slowly, a lazy, heavy glide rather than a snap.
            lerp: 0.05,
            wheelMultiplier: 0.8,
            touchMultiplier: 1.2,
            anchors: { duration: 1.8 },
            // A nested scroller (an overflowing panel, a long select)
            // keeps the browser's own scroll rather than fighting this one.
            allowNestedScroll: true,
        });

        return () => lenis.destroy();
    }, []);

    return null;
}
