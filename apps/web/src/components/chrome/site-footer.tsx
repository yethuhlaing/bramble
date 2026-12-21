import DoodleCrewFooter from "@/components/ui/doodle-crew-footer";

/**
 * The last page of the sketchbook.
 *
 * This is where the product's drawn voice is loudest — BRAMBLE stamped
 * across the page with a few characters sitting on the letters — and it is
 * deliberately the only place that loud. Everything above it is a parent
 * doing an errand; this is the signature at the bottom of the note.
 *
 * The field is a warm dawn gradient that starts at the page's own canvas,
 * so the night CTA card above sits on it and the page warms into the foot.
 * Grain breaks the gradient's 8-bit steps. Ink lines, ember accents, Geist
 * throughout, brand Buttons. The crew is small (four, not six): the
 * wordmark is seven letters and a crowded one stops reading as a word.
 */
export function SiteFooter() {
    return (
        <DoodleCrewFooter
            className="grain"
            wordmark="BRAMBLE"
            brand="bramble"
            /* One hue: the letters alternate the two ember tones that hold
               up on a light field, like one crayon pressed harder and softer. */
            letterColors={["var(--ember-deep)", "var(--ember)"]}
            blurb="Bedtime stories written around one child — their name, their people, the thing they are actually worried about this week. Written by you, drawn by us."
            tagline="The hero of the story already lives in your house."
            height="620px"
            doodleCount={9}
            doodles={["star", "heart", "sparkle", "spiral", "star", "heart"]}
            crew={[
                {
                    kind: "bird",
                    letter: 1,
                    seat: "top",
                    offset: 0.02,
                    name: "Pip",
                    says: "I do the drawing round here.",
                },
                {
                    kind: "kid",
                    letter: 3,
                    seat: "top",
                    offset: -0.05,
                    name: "The hero",
                    says: "That one's about me.",
                },
                {
                    kind: "cat",
                    letter: 4,
                    seat: "front",
                    offset: 0.38,
                    flip: true,
                    name: "The cat",
                    says: "I'm in chapter two.",
                },
                {
                    kind: "mushroom",
                    letter: 6,
                    seat: "front",
                    offset: 0.1,
                    scale: 0.95,
                    name: "Morel",
                    says: "Someone has to grow the woods.",
                },
            ]}
            columns={[
                {
                    title: "Stories",
                    links: [
                        { label: "Make a story", href: "/home" },
                        { label: "Your library", href: "/library" },
                        { label: "Your kids", href: "/children" },
                    ],
                },
                {
                    title: "For parents",
                    links: [
                        { label: "How it works", href: "/#how" },
                        { label: "What we don't do", href: "/#safety" },
                        { label: "Your child's data", href: "/account" },
                    ],
                },
                {
                    title: "Account",
                    links: [
                        { label: "Sign in", href: "/login" },
                        { label: "Create an account", href: "/register" },
                        { label: "Billing", href: "/account" },
                    ],
                },
            ]}
            actions={[
                {
                    label: "Make a story",
                    href: "/home",
                    variant: "solid",
                },
                {
                    label: "See the Library",
                    href: "/library",
                    variant: "outline",
                },
            ]}
            copyright={`© ${new Date().getFullYear()} Bramble. Drawn by hand.`}
            /* No href on Privacy and Terms: those pages are not written yet,
               and a drawn footer that links to nothing is still better than
               one that links to a 404. The renderer drops the link and keeps
               the label. */
            legal={[
                { label: "Privacy" },
                { label: "Terms" },
                { label: "Children's data", href: "/account" },
            ]}
            socials={[]}
        />
    );
}

export default SiteFooter;
