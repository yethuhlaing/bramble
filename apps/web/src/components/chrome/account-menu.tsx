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
 * trigger, and the trigger is a 32px circle.
 */
export function AccountMenu({ email }: { email: string }) {
    const initial = email.trim().slice(0, 1).toUpperCase() || "?";

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                aria-label={`Account — signed in as ${email}`}
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full bg-ink text-[13px] font-medium text-white outline-hidden focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2"
            >
                {initial}
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                sideOffset={8}
                className="w-60"
            >
                <p className="truncate px-2.5 py-2 text-[13px] text-ink-3">
                    {email}
                </p>
                <DropdownMenuSeparator />
                {FOOT_NAV.map((item) => (
                    <DropdownMenuItem
                        key={item.href}
                        render={<Link href={item.href} />}
                    >
                        <item.Icon className="size-4 shrink-0 text-ink-3" />
                        {item.label}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export default AccountMenu;
