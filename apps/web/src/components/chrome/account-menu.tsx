"use client";

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@bramble/ui/components/dropdown-menu";
import Link from "next/link";

import { FOOT_NAV } from "@/components/chrome/nav";

/**
 * The avatar in the top right, and what is behind it.
 *
 * Settings and Account used to exist twice over: a gear beside this avatar,
 * and a second list of the same two rooms at the foot of the sidebar. Four
 * controls, two destinations — and the rail paid for it, because a map of
 * the product was carrying two doors that are not part of the product.
 *
 * They live here now, which is where a signed-in person looks for them. The
 * initial is the affordance; the email is the first line of the menu, so the
 * "which account am I in" question that the `title` attribute used to answer
 * on hover is answered by opening it.
 *
 * The width is set here rather than inherited: the popup anchors to its
 * trigger, and the trigger is a 44px circle.
 */
export function AccountMenu({ email }: { email: string }) {
    const initial = email.trim().slice(0, 1).toUpperCase() || "?";

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                aria-label={`Account — signed in as ${email}`}
                className="bg-primary text-primary-foreground font-display focus-visible:ring-ring grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-sm shadow-[0_6px_18px_-8px_color-mix(in_oklab,var(--coral)_65%,transparent)] outline-hidden transition-transform hover:-translate-y-0.5 focus-visible:ring-2"
            >
                {initial}
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                sideOffset={8}
                className="w-60 p-1"
            >
                <p className="text-muted-foreground truncate px-2 py-2 text-xs">
                    {email}
                </p>
                <DropdownMenuSeparator />
                {FOOT_NAV.map((item) => (
                    <DropdownMenuItem
                        key={item.href}
                        className="cursor-pointer text-sm"
                        render={<Link href={item.href} />}
                    >
                        <item.Mark className={`size-4 shrink-0 ${item.tone}`} />
                        {item.label}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export default AccountMenu;
