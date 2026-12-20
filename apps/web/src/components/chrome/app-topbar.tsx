"use client";

import { Button } from "@bramble/ui/components/button";
import { ChevronRight, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { AccountMenu } from "@/components/chrome/account-menu";
import { activeItem, pageTitle } from "@/components/chrome/nav";

/**
 * The thin line across the top of the workbench.
 *
 * It answers one question — where am I — and holds the one control that
 * belongs to the whole app rather than to any page: the avatar, and behind
 * it Settings and Account. On a small screen it also carries the menu
 * button, because the sidebar is a drawer down there.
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

    // A leaf under a section (a shelf, a child, a story in progress) gets a
    // crumb back to the section; a section's own page does not need one.
    const deep =
        Boolean(section) &&
        pathname !== section?.href &&
        // A leaf that has no name of its own is shown as its section, once.
        title !== section?.label;

    return (
        <header className="sticky top-0 z-30 border-b border-hairline bg-canvas/80 backdrop-blur">
            <div className="flex h-14 items-center gap-3 px-4 md:px-7">
                <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={onOpenMenu}
                    aria-label="Open the menu"
                    className="md:hidden"
                >
                    <Menu />
                </Button>

                <div className="flex min-w-0 items-center gap-1.5">
                    {deep && section ? (
                        <>
                            <Link
                                href={section.href}
                                className="hidden text-[13px] text-ink-3 transition-colors hover:text-ink sm:inline"
                            >
                                {section.label}
                            </Link>
                            <ChevronRight
                                className="hidden size-3.5 shrink-0 text-ink-3 sm:block"
                                aria-hidden="true"
                            />
                        </>
                    ) : null}
                    <h3 className="truncate text-[18px] leading-[26px]">
                        {title}
                    </h3>
                </div>

                <div className="ml-auto flex items-center gap-2.5">
                    <AccountMenu email={email} />
                </div>
            </div>
        </header>
    );
}

export default AppTopbar;
