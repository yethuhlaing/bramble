"use client";

import { Checkbox } from "@bramble/ui/components/checkbox";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";

import { SettingsRow } from "@/components/settings/settings-layout";
import { useTRPC } from "@/utils/trpc";

/**
 * The one email this product sends, and the switch for it.
 *
 * When no mail provider is configured the switch is still real — the
 * preference is stored either way — but the row says nothing will arrive,
 * rather than letting a Guardian wonder why it never came.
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
    const id = useId();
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
        <SettingsRow
            htmlFor={id}
            label="Story ready email"
            description={
                deliverable
                    ? "Email me when a story finishes. The only email we send."
                    : "Email isn't set up yet — your choice is saved for when it is."
            }
            control={
                <Checkbox
                    id={id}
                    checked={on}
                    disabled={save.isPending}
                    onCheckedChange={(next) => {
                        setOn(next);
                        save.mutate({ notifyStoryReady: next });
                    }}
                />
            }
        />
    );
}
