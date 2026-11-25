"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

/**
 * Sign out lands on `/` — the landing page, which is what a signed-out
 * visitor is supposed to see. `router.refresh()` after the push throws away the
 * cached server render of the signed-in surface, so the Home does not flash
 * back from the router cache on a Back press.
 */
export default function SignOutButton() {
    const router = useRouter();
    const [signingOut, setSigningOut] = useState(false);

    return (
        <button
            type="button"
            disabled={signingOut}
            className="sketch-btn bg-card disabled:pointer-events-none disabled:opacity-50"
            onClick={async () => {
                setSigningOut(true);
                await authClient.signOut({
                    fetchOptions: {
                        onSuccess: () => {
                            router.push("/");
                            router.refresh();
                        },
                        onError: (error) => {
                            setSigningOut(false);
                            toast.error(
                                error.error.message ||
                                    "Could not sign out. Try again.",
                            );
                        },
                    },
                });
            }}
        >
            {signingOut ? "Signing out…" : "Sign out"}
        </button>
    );
}
