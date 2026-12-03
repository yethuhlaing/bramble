"use client";

import {
    ChevronMark,
    GearMark,
    MenuMark,
} from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { activeItem, pageTitle } from "@/components/chrome/nav";

/**
 * The thin line across the top of the workbench.
 *
 * It answers one question — where am I — and holds the two controls that
 * belong to the whole app rather than to any page: the way to Settings and
 * the way to the account. On a small screen it also carries the menu button,
 * because the sidebar is a drawer down there.
 *
 * The crumb is computed from the path, not passed down, so no page can
 * forget to set it and no page can set it wrong.
 */
export function AppTopbar({
    onOpenMenu,
    email,
}: {
    onOpenMenu: () => void;
    email: string;
}) {
    const pathname = usePathname();
    const section = activeItem(pathname);
    const title = pageTitle(pathname);
    const initial = email.trim().slice(0, 1).toUpperCase() || "?";

    // A leaf under a section (a shelf, a child, a story in progress) gets a
    // crumb back to the section; a section's own page does not need one.
    const deep =
        Boolean(section) &&
        pathname !== section?.href &&
        // A leaf that has no name of its own is shown as its section, once.
        title !== section?.label;

    return (
        <header className="border-rule bg-background/85 sticky top-0 z-30 border-b border-dashed backdrop-blur-[3px]">
            <div className="flex h-16 items-center gap-3 px-4 md:px-7">
                <button
                    type="button"
                    onClick={onOpenMenu}
                    aria-label="Open the menu"
                    className="sketch-btn size-11 rounded-full p-0 md:hidden"
                >
                    <MenuMark className="size-5" />
                </button>

                <div className="flex min-w-0 items-center gap-1.5">
                    {deep && section ? (
                        <>
                            <Link
                                href={section.href}
                                className="text-muted-foreground hover:text-coral hidden text-sm font-semibold transition-colors sm:inline"
                            >
                                {section.label}
                            </Link>
                            <ChevronMark
                                className="text-rule hidden size-4 shrink-0 sm:block"
                                aria-hidden="true"
                            />
                        </>
                    ) : null}
                    <h2 className="font-display truncate text-lg leading-none tracking-tight">
                        {title}
                    </h2>
                </div>

                <div className="ml-auto flex items-center gap-2.5">
                    {/* Settings is a destination now rather than a section of
                        the account, so it needs a door that is not behind the
                        menu button on a phone. */}
                    <Link
                        href={"/settings" as Route}
                        aria-label="Settings"
                        title="Settings"
                        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring grid size-11 shrink-0 place-items-center rounded-full outline-hidden transition-colors focus-visible:ring-2"
                    >
                        <GearMark className="size-5" />
                    </Link>
                    <Link
                        href="/account"
                        aria-label={`Account — signed in as ${email}`}
                        title={email}
                        className="bg-primary text-primary-foreground font-display focus-visible:ring-ring grid size-11 shrink-0 place-items-center rounded-full text-sm shadow-[0_6px_18px_-8px_color-mix(in_oklab,var(--coral)_65%,transparent)] outline-hidden transition-transform hover:-translate-y-0.5 focus-visible:ring-2"
                    >
                        {initial}
                    </Link>
                </div>
            </div>
        </header>
    );
}

export default AppTopbar;
