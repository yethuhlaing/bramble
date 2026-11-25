import Link from "next/link";

import { Wordmark } from "@/components/chrome/wordmark";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * The public site's top line: wordmark left, anchors centre, door right.
 * Sticky, so "Get started" never scrolls away from a convinced parent.
 *
 * A parent who is already signed in gets a different door: offering them
 * "Get started" on a product they have bought is the one thing this line
 * must not do.
 */
const LINKS = [
    { href: "#how", label: "How it works" },
    { href: "#pricing", label: "Pricing" },
    { href: "#faq", label: "FAQ" },
] as const;

export function LandingNav({ signedIn = false }: { signedIn?: boolean }) {
    return (
        <header className="bg-background/85 sticky top-0 z-40 backdrop-blur-md">
            <div className="mx-auto flex w-full max-w-6xl items-center gap-6 px-5 py-4 md:px-8">
                <Link href="/" aria-label="Bramble home">
                    <Wordmark className="text-2xl" />
                </Link>

                <nav className="mx-auto hidden items-center gap-7 md:flex">
                    {LINKS.map((link) => (
                        <a
                            key={link.href}
                            href={link.href}
                            className="hover:text-coral text-sm font-semibold transition-colors"
                        >
                            {link.label}
                        </a>
                    ))}
                </nav>

                <div className="ml-auto flex items-center gap-2 md:ml-0">
                    <ThemeToggle />
                    {signedIn ? (
                        <Link
                            href="/home"
                            className="sketch-btn sketch-btn-solid"
                        >
                            Your Home
                        </Link>
                    ) : (
                        <>
                            <Link
                                href="/login"
                                className="hover:text-coral hidden px-2 text-sm font-semibold transition-colors sm:block"
                            >
                                Sign in
                            </Link>
                            <Link
                                href="/register"
                                className="sketch-btn sketch-btn-solid"
                            >
                                Get started
                            </Link>
                        </>
                    )}
                </div>
            </div>
            <hr className="sketch-rule" />
        </header>
    );
}
