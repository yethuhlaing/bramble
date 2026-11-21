"use client";

import { Sidekick } from "@bramble/ui/components/brand/sidekick";
import {
    CrossMark,
    DoorMark,
    PanelMark,
    PlusMark,
    Squiggle,
} from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { NAV } from "@/components/chrome/nav";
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
                {NAV.map((item) => {
                    const active = item.match.some(
                        (p) => pathname === p || pathname.startsWith(`${p}/`),
                    );

                    return (
                        <li key={item.href}>
                            <Link
                                href={item.href}
                                onClick={onNavigate}
                                data-active={active}
                                aria-current={active ? "page" : undefined}
                                title={lean ? item.label : undefined}
                                className={`sketch-nav ${
                                    lean ? "justify-center px-0 py-3" : ""
                                }`}
                            >
                                <item.Mark
                                    className={`size-5 shrink-0 ${
                                        active
                                            ? "text-coral"
                                            : "text-muted-foreground"
                                    }`}
                                />
                                {lean ? (
                                    <span className="sr-only">
                                        {item.label}
                                    </span>
                                ) : (
                                    <span className="min-w-0 flex-1">
                                        <span className="block leading-tight">
                                            {item.label}
                                        </span>
                                        <span className="hand text-muted-foreground block text-base leading-tight">
                                            {item.note}
                                        </span>
                                    </span>
                                )}
                            </Link>
                        </li>
                    );
                })}
            </ul>

            <Squiggle
                className="text-rule mt-6 h-2 w-full shrink-0"
                aria-hidden="true"
            />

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

            {/* Pip sits at the bottom of the page, as a drawing in a margin
                does. Hidden when the strip is folded: a fox in a 5rem column
                is a blob. */}
            {lean ? null : (
                <div className="mt-auto flex flex-col items-center gap-3 pt-10">
                    <Sidekick size={88} />
                    <Link
                        href="/account"
                        onClick={onNavigate}
                        className="sketch-nav w-full"
                        data-active={
                            pathname === "/account" ||
                            pathname.startsWith("/account/")
                        }
                    >
                        <DoorMark className="text-muted-foreground size-5 shrink-0" />
                        <span>Account</span>
                    </Link>
                </div>
            )}

            {lean ? (
                <div className="mt-auto pt-10">
                    <Link
                        href="/account"
                        onClick={onNavigate}
                        title="Account"
                        className="sketch-nav justify-center px-0 py-3"
                        data-active={
                            pathname === "/account" ||
                            pathname.startsWith("/account/")
                        }
                    >
                        <DoorMark className="text-muted-foreground size-5" />
                        <span className="sr-only">Account</span>
                    </Link>
                </div>
            ) : null}
        </nav>
    );
}

export default AppSidebar;
