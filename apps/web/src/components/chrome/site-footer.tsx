import DoodleCrewFooter from "@/components/ui/doodle-crew-footer";

/**
 * The last page of the sketchbook.
 *
 * This is where the product's drawn voice is loudest — BRAMBLE stamped
 * across the page with a few characters sitting on the letters — and it is
 * deliberately the only place that loud. Everything above it is a parent
 * doing an errand; this is the signature at the bottom of the note.
 *
 * `preset="auto"` makes it read the page's own --color-background and
 * --color-foreground, so it turns over with the theme switch and never needs
 * its own palette. The crew is small (four, not six): the wordmark is seven
 * letters and a crowded one stops reading as a word.
 */
export function SiteFooter() {
    return (
        <DoodleCrewFooter
            wordmark="BRAMBLE"
            brand="bramble"
            /* Everything set in the brand's own faces, straight from the
               theme tokens: the display face for the wordmark, the heading
               face for the blurb and tagline, the body face for the chrome.
               The four crayon brights cycle letter by letter — coral, sun,
               sage, sky — like a child colouring each letter with a
               different crayon. */
            fontFamily="var(--font-display)"
            serifFamily="var(--font-heading)"
            sansFamily="var(--font-sans)"
            letterColors={[
                "var(--coral)",
                "var(--sun)",
                "var(--sage)",
                "var(--sky)",
            ]}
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
                        { label: "Make a story", href: "/stories/new" },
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
                    href: "/stories/new",
                    icon: "star",
                    variant: "solid",
                },
                {
                    label: "See the Library",
                    href: "/library",
                    icon: "heart",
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
