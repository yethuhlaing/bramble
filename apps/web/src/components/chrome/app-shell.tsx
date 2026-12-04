"use client";

import { usePathname } from "next/navigation";
import * as React from "react";

import { AppSidebar } from "@/components/chrome/app-sidebar";
import { AppTopbar } from "@/components/chrome/app-topbar";

const FOLD_KEY = "bramble:sidebar-folded";

/** Routes that are a task rather than a place: no rail, one way out. */
const FOCUS = "/stories";

/**
 * The signed-in workbench: a sidebar down the left, a thin line across the
 * top, and the page itself filling what is left.
 *
 * Why a shell at all. The signed-in app used to be laid out like the landing
 * page — one narrow column, centred, with the loud footer underneath — and
 * that is the wrong shape for the job. A parent here is not being sold to;
 * they are doing a task, usually a repeat one, usually at night, and they
 * want the same four doors in the same place every time. So: persistent
 * navigation, a fixed place for "where am I", and the width to actually put
 * a shelf of books on screen.
 *
 * The drawing did not go anywhere. The strip is a sketchbook's tabbed edge,
 * the rules are dashed, every mark is the same pen as the landing page, and
 * Pip lives at the foot of the sidebar. What changed is the geometry.
 *
 * This component owns exactly two pieces of state — is the drawer open, is
 * the strip folded — and nothing else. The fold is remembered per browser;
 * a read that throws (private mode, blocked storage) simply means unfolded.
 *
 * One exception to all of it: making a story. `/stories/*` is a single task
 * with its own steps and its own way back through them, and run inside the
 * full chrome it had three navigation systems arguing at once — the rail
 * saying "Make", the crumb saying "Make › New story", and the flow's own
 * back pill saying "Home". The rail goes away for the duration; the topbar
 * keeps the one door out.
 */
export function AppShell({
    email,
    children,
}: {
    email: string;
    children: React.ReactNode;
}) {
    const pathname = usePathname();
    const focus = pathname === FOCUS || pathname.startsWith(`${FOCUS}/`);

    const [drawer, setDrawer] = React.useState(false);
    const [folded, setFolded] = React.useState(false);

    React.useEffect(() => {
        try {
            setFolded(window.localStorage.getItem(FOLD_KEY) === "1");
        } catch {
            // No storage, no memory. The default is the useful one.
        }
    }, []);

    const toggleFold = React.useCallback(() => {
        setFolded((was) => {
            const now = !was;
            try {
                window.localStorage.setItem(FOLD_KEY, now ? "1" : "0");
            } catch {
                // Not worth telling anyone about.
            }
            return now;
        });
    }, []);

    const closeDrawer = React.useCallback(() => setDrawer(false), []);

    // Escape closes the drawer, and while it is open the page behind it does
    // not scroll — it is a sheet over the work, not another column.
    React.useEffect(() => {
        if (focus) setDrawer(false);
    }, [focus]);

    React.useEffect(() => {
        if (!drawer) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setDrawer(false);
        };
        window.addEventListener("keydown", onKey);
        const prior = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = prior;
        };
    }, [drawer]);

    return (
        <div className="bg-background flex h-svh overflow-hidden">
            {/* The strip. Sticky rather than fixed: it keeps its own scroll
                for a long nav without taking the page's. */}
            {focus ? null : (
                <div className="hidden h-full md:block">
                    <AppSidebar collapsed={folded} onToggle={toggleFold} />
                </div>
            )}

            {/* The same strip as a sheet, on a phone. */}
            {drawer && !focus ? (
                <div className="fixed inset-0 z-50 md:hidden">
                    <button
                        type="button"
                        aria-label="Close the menu"
                        onClick={closeDrawer}
                        className="absolute inset-0 bg-[color-mix(in_oklab,var(--ink)_55%,transparent)]"
                    />
                    <div className="absolute inset-y-0 left-0 w-[17rem] max-w-[85vw] shadow-[12px_0_40px_-12px_color-mix(in_oklab,var(--ink)_45%,transparent)]">
                        <AppSidebar
                            variant="drawer"
                            collapsed={false}
                            onToggle={toggleFold}
                            onNavigate={closeDrawer}
                            onClose={closeDrawer}
                        />
                    </div>
                </div>
            ) : null}

            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <AppTopbar
                    onOpenMenu={() => setDrawer(true)}
                    email={email}
                    focus={focus}
                />
                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
                    {children}
                </div>
            </div>
        </div>
    );
}

export default AppShell;
