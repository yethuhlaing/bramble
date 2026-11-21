"use client";

import { ChevronMark, MenuMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { activeItem, pageTitle } from "@/components/chrome/nav";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * The thin line across the top of the workbench.
 *
 * It answers one question — where am I — and holds the two controls that
 * belong to the whole app rather than to any page: the light switch and the
 * way to the account. On a small screen it also carries the menu button,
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
    const deep = Boolean(section) && pathname !== section?.href;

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
                                className="text-muted-foreground hover:text-foreground hidden text-sm font-semibold transition-colors sm:inline"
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
                    <ThemeToggle />
                    <Link
                        href="/account"
                        aria-label={`Account — signed in as ${email}`}
                        title={email}
                        className="border-ink bg-card font-display ink-rough-soft focus-visible:ring-ring grid size-11 shrink-0 place-items-center rounded-full border-2 text-sm outline-hidden focus-visible:ring-2"
                        style={{ boxShadow: "0 3px 0 0 var(--coral)" }}
                    >
                        {initial}
                    </Link>
                </div>
            </div>
        </header>
    );
}

export default AppTopbar;
