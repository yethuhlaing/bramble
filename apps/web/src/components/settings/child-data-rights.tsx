"use client";

import { Button } from "@bramble/ui/components/button";
import { Input } from "@bramble/ui/components/input";
import { Label } from "@bramble/ui/components/label";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import { SettingsRow } from "@/components/settings/settings-layout";
import { useTRPC } from "@/utils/trpc";

/** One Child as this panel needs them: a name to confirm, and a tally to show. */
export type ChildDataSummary = {
    id: string;
    name: string;
    bookCount: number;
};

/**
 * The data-rights surface (S15), one row per child. Deletion itself belongs
 * to `child.delete`, which purges stored objects and then the row; all this
 * owns is making the step unmistakable: the first press only opens the
 * confirmation, which says it cannot be undone, and the final button stays
 * disabled until the Guardian types the Child's name.
 */
export default function ChildDataRights({
    children,
}: {
    children: ChildDataSummary[];
}) {
    if (children.length === 0) {
        return (
            <SettingsRow
                label="No children yet"
                description="Nothing is stored until you add a child."
            />
        );
    }

    return (
        <>
            {children.map((child) => (
                <ChildRow key={child.id} child={child} />
            ))}
        </>
    );
}

function ChildRow({ child }: { child: ChildDataSummary }) {
    const router = useRouter();
    const trpc = useTRPC();
    const confirmId = useId();
    const [confirming, setConfirming] = useState(false);
    const [typed, setTyped] = useState("");

    const purge = useMutation(
        trpc.child.delete.mutationOptions({
            onSuccess: () => {
                toast.success(`${child.name}'s data was deleted.`);
                setConfirming(false);
                setTyped("");
                router.refresh();
            },
            onError: () => {
                toast.error(
                    "The deletion did not finish. Nothing was half-removed — try again.",
                );
            },
        }),
    );

    const matches = typed.trim().toLowerCase() === child.name.toLowerCase();
    const books =
        child.bookCount === 1 ? "1 book" : `${child.bookCount} books`;

    function cancel() {
        setConfirming(false);
        setTyped("");
    }

    return (
        <SettingsRow
            label={child.name}
            description={`Profile, stories and ${books}`}
            control={
                confirming ? null : (
                    <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirming(true)}
                    >
                        Delete data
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
                        className="type-small text-ink-2"
                    >
                        Permanently deletes {child.name}&rsquo;s profile,
                        stories, books and illustrations.{" "}
                        <strong className="text-danger">
                            This can&rsquo;t be undone.
                        </strong>
                    </p>

                    <div className="space-y-1.5">
                        <Label htmlFor={confirmId}>
                            Type <strong>{child.name}</strong> to confirm
                        </Label>
                        <Input
                            id={confirmId}
                            autoComplete="off"
                            value={typed}
                            onChange={(event) => setTyped(event.target.value)}
                            className="max-w-xs"
                        />
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <Button
                            variant="danger"
                            size="sm"
                            disabled={!matches || purge.isPending}
                            onClick={() => purge.mutate({ childId: child.id })}
                        >
                            {purge.isPending ? "Deleting…" : "Delete forever"}
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={purge.isPending}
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
