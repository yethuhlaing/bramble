"use client";

import { BrambleLogo } from "@bramble/ui/components/brand/logo";
import { Button } from "@bramble/ui/components/button";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * The public site's top line: anchors left, lockup centre, door right.
 * Sticky, so "Start a story" never scrolls away from a convinced Guardian.
 *
 * A Guardian who is already signed in gets a different door: offering them
 * the start on a product they already use is the one thing this line must
 * not do.
 */
const LINKS = [
    { href: "#how", label: "How it works" },
    { href: "#pricing", label: "Pricing" },
    { href: "#faq", label: "FAQ" },
] as const;

export function LandingNav({ signedIn = false }: { signedIn?: boolean }) {
    const [scrolled, setScrolled] = useState(false);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 8);
        onScroll();
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    return (
        <header
            className={`sticky top-0 z-40 border-b bg-canvas/80 backdrop-blur-md transition-colors ${
                scrolled ? "border-hairline" : "border-transparent"
            }`}
        >
            <div className="mx-auto grid h-16 w-full max-w-[1200px] grid-cols-[1fr_auto_1fr] items-center px-5 md:px-8">
                <nav className="hidden items-center gap-2 md:flex">
                    {LINKS.map((link) => (
                        <Button
                            key={link.href}
                            variant="outline"
                            size="sm"
                            render={<a href={link.href} />}
                        >
                            {link.label}
                        </Button>
                    ))}
                </nav>
                <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label={open ? "Close the menu" : "Open the menu"}
                    aria-expanded={open}
                    onClick={() => setOpen((was) => !was)}
                    className="md:hidden"
                >
                    {open ? <X /> : <Menu />}
                </Button>

                <Link
                    href="/"
                    aria-label="Bramble home"
                    className="rounded-md px-1 outline-hidden focus-visible:ring-2 focus-visible:ring-sage"
                >
                    <BrambleLogo />
                </Link>

                <div className="flex items-center justify-end gap-2">
                    {signedIn ? (
                        <Button size="sm" render={<Link href="/home" />}>
                            Your home
                        </Button>
                    ) : (
                        <>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="hidden sm:inline-flex"
                                render={<Link href="/login" />}
                            >
                                Sign in
                            </Button>
                            <Button size="sm" render={<Link href="/home" />}>
                                Start a story
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {open ? (
                <nav className="border-t border-hairline bg-paper px-5 py-3 md:hidden">
                    <ul className="flex flex-col">
                        {LINKS.map((link) => (
                            <li key={link.href}>
                                <a
                                    href={link.href}
                                    onClick={() => setOpen(false)}
                                    className="block py-2.5 text-[15px] font-medium text-ink"
                                >
                                    {link.label}
                                </a>
                            </li>
                        ))}
                        {signedIn ? null : (
                            <li>
                                <Link
                                    href="/login"
                                    className="block py-2.5 text-[15px] font-medium text-ink-2"
                                >
                                    Sign in
                                </Link>
                            </li>
                        )}
                    </ul>
                </nav>
            ) : null}
        </header>
    );
}
