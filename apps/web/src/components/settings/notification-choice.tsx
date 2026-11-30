"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

/**
 * The one email this product sends, and the switch for it.
 *
 * When no mail provider is configured the switch is still real — the
 * preference is stored either way — but the screen says plainly that nothing
 * will arrive, rather than letting a Guardian turn on an email that cannot
 * be sent and wonder why it never came.
 */
export default function NotificationChoice({
    initial,
    deliverable,
}: {
    initial: boolean;
    /** Whether a mail provider is actually configured. */
    deliverable: boolean;
}) {
    const trpc = useTRPC();
    const [on, setOn] = useState(initial);

    const save = useMutation(
        trpc.preferences.setNotifications.mutationOptions({
            onError: () => {
                setOn((value) => !value);
                toast.error("That didn't save. Try again in a moment.");
            },
        }),
    );

    return (
        <div className="space-y-4">
            <label className="sketch-line bg-card flex cursor-pointer items-start gap-4 rounded-2xl px-4 py-4">
                <input
                    type="checkbox"
                    checked={on}
                    disabled={save.isPending}
                    onChange={(event) => {
                        const next = event.target.checked;
                        setOn(next);
                        save.mutate({ notifyStoryReady: next });
                    }}
                    className="accent-coral mt-1 size-5 shrink-0"
                />
                <span>
                    <span className="block font-semibold">
                        Tell me when a story has finished
                    </span>
                    <span className="text-muted-foreground block text-sm leading-snug">
                        A story takes a few minutes to draw. This is the email
                        that lets you close the laptop and come back to it.
                    </span>
                </span>
            </label>

            {deliverable ? null : (
                <p className="bg-sun-soft text-ink rounded-2xl px-4 py-3 text-sm">
                    No mail is set up on this deployment yet, so nothing will
                    actually arrive. Your choice is saved and will be honoured
                    the moment it is.
                </p>
            )}

            <p className="text-muted-foreground text-sm">
                This is the only email we send. No newsletter, no digest, no
                nudges to come back.
            </p>
        </div>
    );
}
