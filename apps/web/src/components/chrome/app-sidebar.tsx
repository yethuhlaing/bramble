"use client";

import {
    CrossMark,
    PanelMark,
    PlusMark,
} from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
    FOOT_NAV,
    isActive,
    NAV,
    type NavItem,
} from "@/components/chrome/nav";
import { Wordmark } from "@/components/chrome/wordmark";

/**
 * The left-hand strip of the workbench.
 *
 * It is drawn as the tabbed edge of a sketchbook: the wordmark at the top,
 * the sections as tabs — the selected one pressed onto the page with the
 * marker showing beneath it — the one stamped action under them, and Pip at
 * the foot, which is the only thing in the signed-in app that moves on its
 * own.
 *
 * Collapsed, it keeps the marks and drops the words. The state lives in the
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
            className={`bg-sidebar flex h-full flex-col ${
                lean ? "w-[5.25rem] px-2.5" : "w-[16.5rem] px-4"
            } border-rule shrink-0 border-r border-dashed py-5 transition-[width] duration-200`}
        >
            <div className="flex items-center gap-2">
                <Link
                    href="/home"
                    aria-label="Bramble home"
                    onClick={onNavigate}
                    className="focus-visible:ring-ring min-w-0 rounded-sm px-1 outline-hidden focus-visible:ring-2"
                >
                    {lean ? (
                        <span className="font-display ink-rough-soft block text-2xl leading-none">
                            B
                        </span>
                    ) : (
                        <Wordmark className="text-lg" />
                    )}
                </Link>

                {isDrawer ? (
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close the menu"
                        className="sketch-btn ml-auto size-10 rounded-full p-0"
                    >
                        <CrossMark className="size-5" />
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={onToggle}
                        aria-label={
                            collapsed
                                ? "Open the sidebar"
                                : "Fold the sidebar away"
                        }
                        aria-expanded={!collapsed}
                        title={collapsed ? "Open" : "Fold away"}
                        className={`text-muted-foreground hover:text-foreground hidden cursor-pointer rounded-md p-1.5 transition-colors md:block ${
                            lean ? "mx-auto mt-2" : "ml-auto"
                        }`}
                    >
                        <PanelMark className="size-5" />
                    </button>
                )}
            </div>

            <ul className={`mt-7 space-y-1.5 ${lean ? "" : "px-0.5"}`}>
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

            <div className="border-rule mt-6 border-t border-dashed" />

            <div className="mt-6">
                <Link
                    href="/stories/new"
                    onClick={onNavigate}
                    title={lean ? "New story" : undefined}
                    className={`sketch-btn sketch-btn-solid w-full ${
                        lean ? "px-0" : ""
                    }`}
                >
                    <PlusMark className="size-4 shrink-0" />
                    {lean ? (
                        <span className="sr-only">New story</span>
                    ) : (
                        "New story"
                    )}
                </Link>
            </div>

            {/* The rooms that are about the Guardian rather than the work.
                They used to be one link written twice — once for the lean
                rail and once for the open one — which is how the two drifted
                apart. One list, one row component, both widths. */}
            <ul className={`mt-auto space-y-1.5 pt-10 ${lean ? "" : "px-0.5"}`}>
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
 * One row of the rail, at either width.
 *
 * Collapsed it keeps the mark and drops the words — but the label still has
 * to reach a screen reader, so it goes to `sr-only` rather than disappearing,
 * and to `title` so a mouse can find out what it is.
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
            data-active={active}
            aria-current={active ? "page" : undefined}
            title={lean ? item.label : undefined}
            className={`sketch-nav group ${lean ? "justify-center px-0 py-3" : ""}`}
        >
            <item.Mark
                className={`ink-rough-soft size-5 shrink-0 ${
                    active
                        ? item.tone
                        : `${item.tone} opacity-60 transition-opacity group-hover:opacity-100`
                }`}
            />
            {lean ? (
                <span className="sr-only">{item.label}</span>
            ) : (
                <span className="min-w-0 flex-1">
                    <span className="block leading-tight">{item.label}</span>
                    <span className="text-muted-foreground block text-xs leading-tight">
                        {item.note}
                    </span>
                </span>
            )}
        </Link>
    );
}

export default AppSidebar;
