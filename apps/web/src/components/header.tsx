"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

import UserMenu from "./user-menu";

export default function Header() {
    const pathname = usePathname();

    // W2: pre-launch, `/` is one screen with no route into the signed-in app.
    // The header's Sign In link would break that, so it is not rendered there.
    if (pathname === "/") {
        return null;
    }

    const links = [
        { to: "/", label: "Home" },
        { to: "/dashboard", label: "Dashboard" },
    ] as const;

    return (
        <div>
            <div className="flex flex-row items-center justify-between px-2 py-1">
                <nav className="flex gap-4 text-lg">
                    {links.map(({ to, label }) => {
                        return (
                            <Link key={to} href={to}>
                                {label}
                            </Link>
                        );
                    })}
                </nav>
                <div className="flex items-center gap-2">
                    <UserMenu />
                </div>
            </div>
            <hr />
        </div>
    );
}
