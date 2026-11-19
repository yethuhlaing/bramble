import { DoorMark } from "@bramble/ui/components/sketch/doodles";
import Link from "next/link";

import { Wordmark } from "@/components/chrome/wordmark";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * The top line of every signed-in page.
 *
 * The product used to have no chrome at all: the Home was an illustrated room
 * and the room was the navigation. That reads as a toy, and the person
 * signing in is a parent with four minutes before bedtime. So the app now has
 * a plain drawn header — wordmark home, the light switch, the way out — and
 * the room is gone.
 */
export function SiteHeader({ accountHref = "/account" as const }) {
    return (
        <header className="border-rule sticky top-0 z-30 border-b border-dashed backdrop-blur-[2px]">
            <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-5 py-3.5 md:px-8">
                <Link
                    href="/home"
                    aria-label="Bramble home"
                    className="focus-visible:ring-ring rounded-sm outline-hidden focus-visible:ring-2 focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--background)]"
                >
                    <Wordmark className="text-xl" />
                </Link>

                <div className="ml-auto flex items-center gap-2.5">
                    <ThemeToggle />
                    <Link
                        href={accountHref}
                        className="sketch-btn h-11 gap-2 px-4"
                    >
                        <DoorMark className="size-5" />
                        <span className="hidden sm:inline">Account</span>
                    </Link>
                </div>
            </div>
        </header>
    );
}

export default SiteHeader;
