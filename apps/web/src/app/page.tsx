import { headers } from "next/headers";

import { SiteFooter } from "@/components/chrome/site-footer";
import { CtaBanner } from "@/components/landing/cta-banner";
import { EmpowerSplit } from "@/components/landing/empower-split";
import { Faq } from "@/components/landing/faq";
import { FeatureTiles } from "@/components/landing/feature-tiles";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { LandingNav } from "@/components/landing/landing-nav";
import { Pricing } from "@/components/landing/pricing";
import { PromoDuo } from "@/components/landing/promo-duo";
import { SmoothScroll } from "@/components/landing/smooth-scroll";
import { StatsBand } from "@/components/landing/stats-band";
import { Testimonials } from "@/components/landing/testimonials";

import { auth } from "../services";

/**
 * The real landing page (waitlist retired): the product is open, so the
 * page's one job is walking a parent to /register.
 *
 * It reads top to bottom as a pitch: the promise (hero), the proof
 * (stats), what you get (feature tiles), how it works (four steps), two
 * loud reasons to care (promo duo), the trust moment (empower split),
 * who already trusts it (testimonials), what it costs (pricing), the
 * careful parent's questions (faq), and one last door (cta banner).
 *
 * Every photo slot is a <KidPhoto/>: a transparent cutout standing on a
 * crayon field, never a photo in a frame. Marketing copy is still marked
 * as placeholder and gets swapped without touching layout.
 *
 * The whole page scrolls under Lenis (<SmoothScroll/>), which is mounted
 * here and nowhere else — see that component for why.
 */
export default async function LandingPage() {
    const session = await auth.api.getSession({ headers: await headers() });

    // A signed-in parent is not bounced to /home. The page is reachable at
    // its own URL whoever asks for it; the session only changes the door in
    // the top line, from "Get started" to the way back into their own Home.
    return (
        <div className="bg-background flex min-h-svh flex-col">
            <SmoothScroll />
            <LandingNav signedIn={Boolean(session?.user)} />

            <main className="flex-1">
                <Hero />
                <StatsBand />
                <FeatureTiles />
                <HowItWorks />
                <PromoDuo />
                <EmpowerSplit />
                <Testimonials />
                <Pricing />
                <Faq />
                <CtaBanner />
            </main>

            <SiteFooter />
        </div>
    );
}
