"use client";

import { Checkbox } from "@bramble/ui/components/checkbox";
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
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-hairline bg-canvas-deep px-4 py-4">
                <Checkbox
                    checked={on}
                    disabled={save.isPending}
                    onCheckedChange={(next) => {
                        setOn(next);
                        save.mutate({ notifyStoryReady: next });
                    }}
                    className="mt-1"
                />
                <span>
                    <span className="block font-medium">
                        Tell me when a story has finished
                    </span>
                    <span className="type-small block text-ink-2">
                        A story takes a few minutes to draw. This is the email
                        that lets you close the laptop and come back to it.
                    </span>
                </span>
            </label>

            {deliverable ? null : (
                <p className="type-small rounded-2xl bg-warn-soft px-4 py-3 text-ink-2">
                    No mail is set up on this deployment yet, so nothing will
                    actually arrive. Your choice is saved and will be honoured
                    the moment it is.
                </p>
            )}

            <p className="type-small text-ink-3">
                This is the only email we send. No newsletter, no digest, no
                nudges to come back.
            </p>
        </div>
    );
}
