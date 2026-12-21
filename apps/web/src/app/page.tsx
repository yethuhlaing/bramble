import { headers } from "next/headers";

import { SiteFooter } from "@/components/chrome/site-footer";
import { CtaBanner } from "@/components/landing/cta-banner";
import { Faq } from "@/components/landing/faq";
import { Features } from "@/components/landing/features";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { LandingNav } from "@/components/landing/landing-nav";
import { Pricing } from "@/components/landing/pricing";
import { Showcase } from "@/components/landing/showcase";
import { SmoothScroll } from "@/components/landing/smooth-scroll";

import { auth } from "../services";

/**
 * The landing page. The product is open, so the page's one job is walking
 * a Guardian to the Home.
 *
 * Top to bottom: the promise and the conversation (hero), the book and
 * the film themselves (showcase), three beats (how it works), what is
 * included (features), what it costs (pricing), the careful parent's
 * questions (faq), one last door.
 *
 * The whole page scrolls under Lenis (<SmoothScroll/>), mounted here and
 * nowhere else — see that component for why.
 */
export default async function LandingPage() {
    const session = await auth.api.getSession({ headers: await headers() });

    // A signed-in Guardian is not bounced to /home. The page is reachable at
    // its own URL whoever asks for it; the session only changes the door in
    // the top line.
    return (
        <div className="flex min-h-svh flex-col bg-canvas">
            <SmoothScroll />
            <LandingNav signedIn={Boolean(session?.user)} />

            <main className="flex-1">
                <Hero />
                <Showcase />
                <HowItWorks />
                <Features />
                <Pricing />
                <Faq />
                <CtaBanner />
            </main>

            <SiteFooter />
        </div>
    );
}
