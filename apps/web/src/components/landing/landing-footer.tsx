import Link from "next/link";

/**
 * The practical footer: link columns and the small print, sitting on the
 * cocoa band above the drawn signature (<SiteFooter/>). Column entries are
 * placeholders until those pages exist — dead links point at "#".
 */

const COLUMNS = [
    {
        title: "Product",
        links: [
            { label: "How it works", href: "/#how" },
            { label: "Pricing", href: "/#pricing" },
            { label: "FAQ", href: "/#faq" },
            { label: "Sign in", href: "/login" },
        ],
    },
    {
        title: "Company",
        links: [
            { label: "About us (placeholder)", href: "#" },
            { label: "Contact (placeholder)", href: "#" },
            { label: "Press & media (placeholder)", href: "#" },
        ],
    },
    {
        title: "For parents",
        links: [
            { label: "Safety promise (placeholder)", href: "#" },
            { label: "Sample story (placeholder)", href: "#" },
            { label: "Help centre (placeholder)", href: "#" },
        ],
    },
    {
        title: "Legal",
        links: [
            { label: "Privacy policy (placeholder)", href: "#" },
            { label: "Terms of use (placeholder)", href: "#" },
        ],
    },
] as const;

export function LandingFooter() {
    return (
        <footer className="bg-cocoa text-cocoa-foreground">
            <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 md:px-8 lg:grid-cols-4">
                {COLUMNS.map((col) => (
                    <nav key={col.title} aria-label={col.title}>
                        <h3 className="font-sans text-sm font-bold tracking-wide uppercase opacity-70">
                            {col.title}
                        </h3>
                        <ul className="mt-4 space-y-2.5">
                            {col.links.map((link) => (
                                <li key={link.label}>
                                    <Link
                                        href={link.href}
                                        className="hover:text-sun text-sm transition-colors"
                                    >
                                        {link.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>
                ))}
            </div>

            <div className="mx-auto w-full max-w-6xl px-5 md:px-8">
                <hr className="border-cocoa-foreground/15" />
                <div className="flex flex-wrap items-center gap-4 py-6 text-xs opacity-70">
                    <p>
                        © {new Date().getFullYear()} Bramble. All rights
                        reserved (placeholder).
                    </p>
                    <p className="ml-auto">
                        Never a photograph — every likeness is drawn.
                    </p>
                </div>
            </div>
        </footer>
    );
}
