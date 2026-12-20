"use client";

import * as React from "react";

import { AppSidebar } from "@/components/chrome/app-sidebar";
import { AppTopbar } from "@/components/chrome/app-topbar";

const FOLD_KEY = "bramble:sidebar-folded";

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
 * This component owns exactly two pieces of state — is the drawer open, is
 * the strip folded — and nothing else. The fold is remembered per browser;
 * a read that throws (private mode, blocked storage) simply means unfolded.
 *
 * The rail is there on every signed-in route, the story flow included. It
 * used to step out for `/stories/*` on the theory that a task wants no
 * map; in practice a parent mid-flow still wants the Library one click
 * away, and the same four doors in the same place is the whole point.
 */
export function AppShell({
    email,
    children,
}: {
    email: string;
    children: React.ReactNode;
}) {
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
            <div className="hidden h-full md:block">
                <AppSidebar collapsed={folded} onToggle={toggleFold} />
            </div>

            {/* The same strip as a sheet, on a phone. */}
            {drawer ? (
                <div className="fixed inset-0 z-50 md:hidden">
                    <button
                        type="button"
                        aria-label="Close the menu"
                        onClick={closeDrawer}
                        className="absolute inset-0 bg-ink/40"
                    />
                    <div className="absolute inset-y-0 left-0 w-[248px] max-w-[85vw] shadow-[24px_0_60px_-30px_oklch(0.17_0.005_100/0.35)]">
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
                <AppTopbar onOpenMenu={() => setDrawer(true)} email={email} />
                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
                    {children}
                </div>
            </div>
        </div>
    );
}

export default AppShell;
