import {
    FaceMark,
    HouseMark,
    PencilMark,
    ShelfMark,
} from "@bramble/ui/components/sketch/doodles";
import type { Route } from "next";

/**
 * The signed-in app's sections, in the order a parent meets them.
 *
 * One list, read by the sidebar, the mobile bar and the topbar's breadcrumb,
 * so those three can never disagree about where you are. `match` is a prefix
 * test rather than equality: `/children/abc` is still "Characters".
 *
 * The reader (`/library/[childId]/[bookId]`) is deliberately absent. It is
 * the one screen a child sees, it runs outside this shell, and it is not a
 * place you navigate *to* from a sidebar.
 */
export type NavItem = {
    href: Route;
    label: string;
    /** The pencil note under the label in the sidebar. */
    note: string;
    Mark: typeof HouseMark;
    /** The crayon this tab's mark is coloured with — the footer wordmark's
     *  letter colours, cycling coral, sun, sage, sky. */
    tone: string;
    /** Path prefixes that light this item up. */
    match: string[];
};

export const NAV: readonly NavItem[] = [
    {
        href: "/home" as Route,
        label: "Home",
        note: "where you left off",
        Mark: HouseMark,
        tone: "text-coral",
        match: ["/home"],
    },
    {
        href: "/stories/new" as Route,
        label: "Make a story",
        note: "about four minutes",
        Mark: PencilMark,
        tone: "text-sun",
        match: ["/stories"],
    },
    {
        href: "/library" as Route,
        label: "Your library",
        note: "everything you've made",
        Mark: ShelfMark,
        tone: "text-sage",
        match: ["/library"],
    },
    {
        href: "/children" as Route,
        label: "Your kids",
        note: "who you're making it for",
        Mark: FaceMark,
        tone: "text-sky",
        match: ["/children"],
    },
] as const;

/** The item a path belongs to, or null for a path outside the sections. */
export function activeItem(pathname: string): NavItem | null {
    // Longest prefix wins, so a future `/library/settings` would not be
    // shadowed by `/library`.
    let best: NavItem | null = null;
    let bestLen = 0;

    for (const item of NAV) {
        for (const prefix of item.match) {
            if (
                (pathname === prefix || pathname.startsWith(`${prefix}/`)) &&
                prefix.length > bestLen
            ) {
                best = item;
                bestLen = prefix.length;
            }
        }
    }

    return best;
}

/** What the topbar calls the current page. */
export function pageTitle(pathname: string): string {
    if (pathname === "/account" || pathname.startsWith("/account/")) {
        return "Account";
    }
    return activeItem(pathname)?.label ?? "Bramble";
}
