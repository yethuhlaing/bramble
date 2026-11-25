import { headers } from "next/headers";

import { SiteFooter } from "@/components/chrome/site-footer";
import { CtaBanner } from "@/components/landing/cta-banner";
import { EmpowerSplit } from "@/components/landing/empower-split";
import { Faq } from "@/components/landing/faq";
import { FeatureTiles } from "@/components/landing/feature-tiles";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingNav } from "@/components/landing/landing-nav";
import { Pricing } from "@/components/landing/pricing";
import { PromoDuo } from "@/components/landing/promo-duo";
import { StatsBand } from "@/components/landing/stats-band";
import { Testimonials } from "@/components/landing/testimonials";
import { VideoTeaser } from "@/components/landing/video-teaser";

import { auth } from "../services";

/**
 * The real landing page (waitlist retired): the product is open, so the
 * page's one job is walking a parent to /register.
 *
 * It reads top to bottom as a pitch: the promise (hero), the proof
 * (stats), what you get (feature tiles), how it works (four steps), two
 * loud reasons to care (promo duo), the trust moment (empower split),
 * where it is going (video teaser),
 * who already trusts it (testimonials), what it costs (pricing), the
 * careful parent's questions (faq), and one last door (cta banner).
 *
 * Every photo slot is a <PlaceholderPhoto/> with its shot written on it,
 * and all marketing copy is marked as placeholder — both get swapped
 * without touching layout.
 */
export default async function LandingPage() {
    const session = await auth.api.getSession({ headers: await headers() });

    // A signed-in parent is not bounced to /home. The page is reachable at
    // its own URL whoever asks for it; the session only changes the door in
    // the top line, from "Get started" to the way back into their own Home.
    return (
        <div className="bg-background flex min-h-svh flex-col">
            <LandingNav signedIn={Boolean(session?.user)} />

            <main className="flex-1">
                <Hero />
                <StatsBand />
                <FeatureTiles />
                <HowItWorks />
                <PromoDuo />
                <EmpowerSplit />
                <VideoTeaser />
                <Testimonials />
                <Pricing />
                <Faq />
                <CtaBanner />
            </main>

            <LandingFooter />
            <SiteFooter />
        </div>
    );
}
