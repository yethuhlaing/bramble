import { BrambleMark } from "@bramble/ui/components/brand/logo";
import type { Route } from "next";
import Link from "next/link";

/**
 * The foot of the public site. Plain: four columns and a line of small
 * print. Entries without a page yet (Privacy, Terms, Contact, Careers)
 * are text, not links to a 404.
 */
const COLUMNS: {
    title: string;
    links: { label: string; href?: Route }[];
}[] = [
    {
        title: "Product",
        links: [
            { label: "How it works", href: "/#how" as Route },
            { label: "Pricing", href: "/#pricing" as Route },
            { label: "FAQ", href: "/#faq" as Route },
        ],
    },
    {
        title: "Resources",
        links: [{ label: "Privacy" }, { label: "Terms" }, { label: "Contact" }],
    },
    {
        title: "Company",
        links: [{ label: "About" }, { label: "Careers" }],
    },
];

export function SiteFooter() {
    return (
        <footer className="border-t border-hairline">
            <div className="mx-auto w-full max-w-[1200px] px-5 py-14 md:px-8">
                <div className="relative grid gap-10 md:grid-cols-4">
                    <div className="pr-8">
                        <p className="type-h3">About</p>
                        <p className="type-small mt-3 max-w-[28ch] text-ink-2">
                            Bedtime stories written around one child — their
                            name, their people, the thing they are worried about
                            this week.
                        </p>
                    </div>
                    {COLUMNS.map((column) => (
                        <div key={column.title}>
                            <p className="type-h3">{column.title}</p>
                            <ul className="mt-3 flex flex-col gap-2">
                                {column.links.map((link) => (
                                    <li
                                        key={link.label}
                                        className="type-small text-ink-2"
                                    >
                                        {link.href ? (
                                            <Link
                                                href={link.href}
                                                className="transition-colors hover:text-sage"
                                            >
                                                {link.label}
                                            </Link>
                                        ) : (
                                            link.label
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                    <BrambleMark className="absolute top-0 right-0 size-8 text-ink" />
                </div>

                <div className="type-small mt-14 grid grid-cols-3 items-center text-ink-3">
                    <span>Privacy</span>
                    <span className="text-center">
                        © Bramble {new Date().getFullYear()}
                    </span>
                    <span className="text-right">Terms</span>
                </div>
            </div>
        </footer>
    );
}

export default SiteFooter;
