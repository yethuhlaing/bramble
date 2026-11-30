"use client";

import { Input } from "@bramble/ui/components/input";
import { Label } from "@bramble/ui/components/label";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";
import { useTRPC } from "@/utils/trpc";

/**
 * Closing the account.
 *
 * Held to the same bar as deleting a Child: the button does not act on its
 * first press, the confirmation says exactly what goes and what does not, and
 * the Guardian types their own email before the final button will do
 * anything. A mis-tap cannot close an account.
 *
 * It also has to be honest about the two things a Guardian would otherwise
 * find out afterwards: a Child someone else also guards is handed over rather
 * than deleted, and the payment receipt lives at Polar and is unreachable
 * once the account is gone.
 */
export default function DeleteAccount({
    email,
    childCount,
    sharedCount,
    paid,
}: {
    email: string;
    /** Children this Guardian would take with them. */
    childCount: number;
    /** Children that would survive, because somebody else guards them too. */
    sharedCount: number;
    paid: boolean;
}) {
    const router = useRouter();
    const trpc = useTRPC();
    const confirmId = useId();
    const [confirming, setConfirming] = useState(false);
    const [typed, setTyped] = useState("");

    const close = useMutation(
        trpc.account.delete.mutationOptions({
            onSuccess: async () => {
                // The row is gone; the cookie in this browser is not. Sign out
                // before leaving, so the next request does not arrive with a
                // session pointing at a user who no longer exists.
                await authClient.signOut().catch(() => {});
                toast.success("Your account is closed. Thanks for trying us.");
                router.push("/");
                router.refresh();
            },
            onError: () => {
                toast.error(
                    "The account was not closed. Nothing was half-removed — try again.",
                );
            },
        }),
    );

    const matches = typed.trim().toLowerCase() === email.toLowerCase();

    if (!confirming) {
        return (
            <button
                type="button"
                onClick={() => setConfirming(true)}
                className="sketch-btn border-destructive/30 bg-destructive/10 text-destructive"
            >
                Close my account
            </button>
        );
    }

    return (
        <div
            role="group"
            aria-labelledby={`${confirmId}-heading`}
            className="border-destructive/30 bg-destructive/5 rounded-2xl border p-4"
        >
            <p
                id={`${confirmId}-heading`}
                className="font-display text-destructive text-lg"
            >
                Close this account for good?
            </p>

            <ul className="mt-2 space-y-1.5 text-sm">
                <li>
                    {childCount === 0
                        ? "There are no children on your account, so there is nothing to delete with it."
                        : `${childCount === 1 ? "The one child" : `All ${childCount} children`} only you look after will be deleted — the profile, every story and book, every illustration, from our database and from storage.`}
                </li>
                {sharedCount > 0 ? (
                    <li>
                        {sharedCount === 1
                            ? "One child is also looked after by somebody else, so they stay — with their stories and books. You are simply removed from them."
                            : `${sharedCount} children are also looked after by somebody else, so they stay — with their stories and books. You are simply removed from them.`}
                    </li>
                ) : null}
                {paid ? (
                    <li>
                        Your unlock was a single payment, so there is no
                        subscription left running and nothing further will be
                        charged. The receipt stays with Polar, our payment
                        provider — <strong>take a copy from the billing
                        portal above first</strong>, because you will not be
                        able to reach it from here afterwards.
                    </li>
                ) : null}
                <li>
                    It happens straight away and{" "}
                    <strong>it cannot be undone</strong>. We keep no copy and no
                    backup you could ask us to restore from.
                </li>
            </ul>

            <div className="mt-4 space-y-2">
                <Label htmlFor={confirmId}>
                    Type <strong>{email}</strong> to confirm
                </Label>
                <Input
                    id={confirmId}
                    autoComplete="off"
                    inputMode="email"
                    value={typed}
                    onChange={(event) => setTyped(event.target.value)}
                    className="max-w-sm"
                />
            </div>

            <div className="mt-4 flex flex-wrap gap-3">
                <button
                    type="button"
                    disabled={!matches || close.isPending}
                    onClick={() => close.mutate()}
                    className="sketch-btn bg-destructive border-transparent text-white disabled:pointer-events-none disabled:opacity-50"
                >
                    {close.isPending ? "Closing…" : "Close my account for good"}
                </button>
                <button
                    type="button"
                    disabled={close.isPending}
                    onClick={() => {
                        setConfirming(false);
                        setTyped("");
                    }}
                    className="sketch-btn bg-card disabled:pointer-events-none disabled:opacity-50"
                >
                    Keep my account
                </button>
            </div>
        </div>
    );
}
