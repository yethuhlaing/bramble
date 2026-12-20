import {
    House,
    LibraryBig,
    type LucideIcon,
    Settings,
    UserRound,
    Users,
} from "lucide-react";
import type { Route } from "next";

/**
 * The signed-in app's sections, in the order a parent meets them.
 *
 * One list, read by the sidebar, the mobile bar and the topbar's breadcrumb,
 * so those three can never disagree about where you are. `match` is a prefix
 * test rather than equality: `/children/abc` is still "Kids".
 *
 * Three sections: Home, Library, Kids. The Home is where you make — it is
 * the Conversation — so there is no "Make" beside it. A Story's or a Film's
 * own screen (`/stories/[id]`, `/films/[id]`) lights nothing: it is the
 * outcome of a telling, reached from the Home or from the Library, and
 * belongs to neither.
 *
 * The reader (`/library/[childId]/[bookId]`) is deliberately absent. It is
 * the one screen a child sees, it runs outside this shell, and it is not a
 * place you navigate *to* from a sidebar.
 */
export type NavItem = {
    href: Route;
    label: string;
    /** The tooltip under the label in the sidebar. */
    note: string;
    Icon: LucideIcon;
    /**
     * Classes that keep an inner detail visible once the icon is tinted on
     * hover or when active — the House's door, the gear's centre — by
     * painting that part in the paper colour. Static strings so Tailwind
     * can see them.
     */
    hole?: string;
    /** Path prefixes that light this item up. */
    match: string[];
};

export const NAV: readonly NavItem[] = [
    {
        href: "/home" as Route,
        label: "Home",
        note: "say what's going on",
        Icon: House,
        hole: "[&>path:first-child]:fill-paper",
        match: ["/home"],
    },
    {
        href: "/library" as Route,
        label: "Library",
        note: "everything you've made",
        Icon: LibraryBig,
        match: ["/library"],
    },
    {
        href: "/children" as Route,
        label: "Kids",
        note: "who you're making it for",
        Icon: Users,
        match: ["/children"],
    },
] as const;

/** A Conversation's own address, under the Home. */
export function conversationHref(conversationId: string): Route {
    return `/home/${conversationId}` as Route;
}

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

/**
 * The two rooms that are about the Guardian rather than about the work.
 *
 * They sit at the foot of the sidebar rather than in NAV, because they are
 * not sections of the product — nobody comes to Bramble to visit Settings.
 * One list, read by the sidebar and by `pageTitle`, so a route added here
 * cannot end up titled "Bramble" by accident.
 */
export const FOOT_NAV: readonly NavItem[] = [
    {
        href: "/settings" as Route,
        label: "Settings",
        note: "how this works for you",
        Icon: Settings,
        hole: "[&>circle]:fill-paper",
        match: ["/settings"],
    },
    {
        href: "/account" as Route,
        label: "Account",
        note: "what you pay for",
        Icon: UserRound,
        match: ["/account"],
    },
] as const;

/**
 * What a page *under* a section is called, by its path shape. A leaf that
 * is not listed falls back to its section's name — the one case the crumb
 * then hides, so "Home › Home" cannot happen.
 */
const LEAF_TITLES: ReadonlyArray<[RegExp, string]> = [
    [/^\/home\/[^/]+$/, "Conversation"],
    [/^\/stories\/[^/]+$/, "Your story"],
    [/^\/films\/[^/]+$/, "Your film"],
    [/^\/library\/[^/]+$/, "Shelf"],
    [/^\/children\/new$/, "New profile"],
    [/^\/children\/[^/]+$/, "Profile"],
];

/** What the topbar calls the current page. */
export function pageTitle(pathname: string): string {
    for (const item of FOOT_NAV) {
        for (const prefix of item.match) {
            if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
                return item.label;
            }
        }
    }
    for (const [pattern, title] of LEAF_TITLES) {
        if (pattern.test(pathname)) return title;
    }
    return activeItem(pathname)?.label ?? "Bramble";
}

/** True when `pathname` belongs to `item` — the sidebar's selected test. */
export function isActive(item: NavItem, pathname: string): boolean {
    return item.match.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
}
