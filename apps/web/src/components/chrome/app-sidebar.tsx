"use client";

import { BrambleLogo, BrambleMark } from "@bramble/ui/components/brand/logo";
import { Button } from "@bramble/ui/components/button";
import { PanelLeft, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { FOOT_NAV, isActive, NAV, type NavItem } from "@/components/chrome/nav";

/**
 * The left-hand rail of the workbench: the lockup at the top, the three
 * sections under it, Settings and Account at the foot.
 *
 * Collapsed, it keeps the icons and drops the words. The state lives in the
 * shell above so the topbar's fold button and this can agree, and so a page
 * navigation never resets it.
 */
export function AppSidebar({
    collapsed,
    onToggle,
    onNavigate,
    onClose,
    variant = "fixed",
}: {
    collapsed: boolean;
    onToggle: () => void;
    /** Called after any link is followed — the drawer uses it to close. */
    onNavigate?: () => void;
    /** Only the drawer passes this; it draws an explicit close button. */
    onClose?: () => void;
    variant?: "fixed" | "drawer";
}) {
    const pathname = usePathname();
    const isDrawer = variant === "drawer";
    const lean = collapsed && !isDrawer;

    return (
        <nav
            aria-label="Sections"
            className={`flex h-full shrink-0 flex-col border-r border-hairline bg-paper py-4 transition-[width] duration-200 ${
                lean ? "w-[72px] px-3" : "w-[248px] px-4"
            }`}
        >
            <div
                className={`flex items-center ${lean ? "flex-col gap-2" : "gap-2"}`}
            >
                <Link
                    href="/home"
                    aria-label="Bramble home"
                    onClick={onNavigate}
                    className="group/logo min-w-0 rounded-md px-1 outline-hidden focus-visible:ring-2 focus-visible:ring-sage"
                >
                    {lean ? (
                        <BrambleMark className="size-6 text-ink transition-colors group-hover/logo:text-sage" />
                    ) : (
                        <BrambleLogo />
                    )}
                </Link>

                {isDrawer ? (
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={onClose}
                        aria-label="Close the menu"
                        className="ml-auto"
                    >
                        <X />
                    </Button>
                ) : (
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={onToggle}
                        aria-label={
                            collapsed
                                ? "Open the sidebar"
                                : "Fold the sidebar away"
                        }
                        aria-expanded={!collapsed}
                        className={lean ? "" : "ml-auto"}
                    >
                        <PanelLeft />
                    </Button>
                )}
            </div>

            <ul className="mt-6 space-y-1">
                {NAV.map((item) => (
                    <li key={item.href}>
                        <NavLink
                            item={item}
                            pathname={pathname}
                            lean={lean}
                            onNavigate={onNavigate}
                        />
                    </li>
                ))}
            </ul>

            <ul className="mt-auto space-y-1">
                {FOOT_NAV.map((item) => (
                    <li key={item.href}>
                        <NavLink
                            item={item}
                            pathname={pathname}
                            lean={lean}
                            onNavigate={onNavigate}
                        />
                    </li>
                ))}
            </ul>
        </nav>
    );
}

/**
 * One row of the rail, at either width. Hover and the active page give the
 * icon a soft duotone tint inside its ink outline — no background block
 * behind it. Active also weighs the label up a step so the cue does not rest
 * on the icon alone.
 */
function NavLink({
    item,
    pathname,
    lean,
    onNavigate,
}: {
    item: NavItem;
    pathname: string;
    lean: boolean;
    onNavigate?: () => void;
}) {
    const active = isActive(item, pathname);

    return (
        <Link
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            title={lean ? item.label : undefined}
            className={`group/nav flex h-10 items-center gap-3 rounded-xl text-[14px] outline-hidden transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-sage ${
                active ? "font-semibold text-ink" : "font-medium text-ink-2"
            } ${lean ? "justify-center px-0" : "px-1.5"}`}
        >
            <span className="grid size-7 shrink-0 place-items-center">
                <item.Icon
                    aria-hidden
                    className={`size-5 transition-colors ${
                        active ? "fill-ink/15" : "group-hover/nav:fill-ink/10"
                    } ${item.hole ?? ""}`}
                />
            </span>
            {lean ? (
                <span className="sr-only">{item.label}</span>
            ) : (
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
            )}
        </Link>
    );
}

export default AppSidebar;
