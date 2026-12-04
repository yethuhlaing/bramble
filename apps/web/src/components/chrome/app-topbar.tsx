"use client";

import { ChevronMark, MenuMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { AccountMenu } from "@/components/chrome/account-menu";
import { activeItem, pageTitle } from "@/components/chrome/nav";

/**
 * The thin line across the top of the workbench.
 *
 * It answers one question — where am I — and holds the one control that
 * belongs to the whole app rather than to any page: the avatar, and behind
 * it Settings and Account. There used to be a gear beside it going to the
 * first of those, and the sidebar listed both again; one door each now. On a
 * small screen it also carries the menu button, because the sidebar is a
 * drawer down there.
 *
 * The crumb is computed from the path, not passed down, so no page can
 * forget to set it and no page can set it wrong.
 */
export function AppTopbar({
    onOpenMenu,
    email,
    focus = false,
}: {
    onOpenMenu: () => void;
    email: string;
    /** On a task route the rail is gone, so this carries the way out. */
    focus?: boolean;
}) {
    const pathname = usePathname();
    const section = activeItem(pathname);
    const title = pageTitle(pathname);

    // A leaf under a section (a shelf, a child, a story in progress) gets a
    // crumb back to the section; a section's own page does not need one.
    const deep =
        !focus &&
        Boolean(section) &&
        pathname !== section?.href &&
        // A leaf that has no name of its own is shown as its section, once.
        title !== section?.label;

    return (
        <header className="border-rule bg-background/85 sticky top-0 z-30 border-b border-dashed backdrop-blur-[3px]">
            <div className="flex h-16 items-center gap-3 px-4 md:px-7">
                {focus ? (
                    // No rail to open, so the slot the menu button had goes
                    // to the only thing a task screen owes anyone: out.
                    <Link
                        href="/home"
                        className="sketch-btn text-muted-foreground hover:text-foreground h-11 shrink-0 gap-1.5 rounded-full px-4 text-sm font-medium"
                    >
                        <ChevronMark
                            className="size-4 rotate-180"
                            aria-hidden="true"
                        />
                        Home
                    </Link>
                ) : (
                    <button
                        type="button"
                        onClick={onOpenMenu}
                        aria-label="Open the menu"
                        className="sketch-btn size-11 rounded-full p-0 md:hidden"
                    >
                        <MenuMark className="size-5" />
                    </button>
                )}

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
                    <AccountMenu email={email} />
                </div>
            </div>
        </header>
    );
}

export default AppTopbar;
