"use client";

import { Button } from "@bramble/ui/components/button";
import { Input } from "@bramble/ui/components/input";
import { Label } from "@bramble/ui/components/label";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import { SettingsRow } from "@/components/settings/settings-layout";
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
                toast.success("Your account was deleted.");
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

    function cancel() {
        setConfirming(false);
        setTyped("");
    }

    return (
        <SettingsRow
            label="Delete account"
            description="Permanently delete your account and your children's data."
            control={
                confirming ? null : (
                    <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirming(true)}
                    >
                        Delete account
                    </Button>
                )
            }
        >
            {confirming ? (
                <div
                    role="group"
                    aria-labelledby={`${confirmId}-heading`}
                    className="space-y-3 rounded-xl bg-danger-soft p-4"
                >
                    <p
                        id={`${confirmId}-heading`}
                        className="text-[14px] font-medium text-danger"
                    >
                        This can&rsquo;t be undone.
                    </p>

                    <ul className="type-small list-disc space-y-1 pl-5 text-ink-2">
                        {childCount > 0 ? (
                            <li>
                                {childCount === 1
                                    ? "1 child"
                                    : `${childCount} children`}{" "}
                                and all their stories, books and illustrations
                                will be deleted.
                            </li>
                        ) : null}
                        {sharedCount > 0 ? (
                            <li>
                                {sharedCount === 1
                                    ? "1 child is"
                                    : `${sharedCount} children are`}{" "}
                                shared with another guardian and will stay with
                                them.
                            </li>
                        ) : null}
                        {paid ? (
                            <li>
                                Download your receipt from{" "}
                                <strong>Billing &amp; receipts</strong> first —
                                you won&rsquo;t be able to reach it afterwards.
                            </li>
                        ) : null}
                    </ul>

                    <div className="space-y-1.5">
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

                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="danger"
                            size="sm"
                            disabled={!matches || close.isPending}
                            onClick={() => close.mutate()}
                        >
                            {close.isPending
                                ? "Deleting…"
                                : "Delete account forever"}
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={close.isPending}
                            onClick={cancel}
                        >
                            Cancel
                        </Button>
                    </div>
                </div>
            ) : null}
        </SettingsRow>
    );
}
