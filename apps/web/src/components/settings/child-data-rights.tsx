"use client";

import { Button } from "@bramble/ui/components/button";
import { Card } from "@bramble/ui/components/card";
import { Input } from "@bramble/ui/components/input";
import { Label } from "@bramble/ui/components/label";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import { useTRPC } from "@/utils/trpc";

/** One Child as this panel needs them: a name to confirm, and a tally to show. */
export type ChildDataSummary = {
    id: string;
    name: string;
    bookCount: number;
};

/**
 * The data-rights surface (S15). Deletion itself belongs to `child.delete`,
 * which purges stored objects and then the row; all this screen owns is making
 * the step unmistakable.
 *
 * "Unmistakable" here means three things, not one: the destructive button
 * never acts on its first press, the confirmation spells out what goes and
 * that it cannot be undone, and the Guardian has to type the Child's name
 * before the final button will do anything. A mis-tap cannot delete a Child.
 */
export default function ChildDataRights({
    children,
}: {
    children: ChildDataSummary[];
}) {
    if (children.length === 0) {
        return (
            <p className="text-ink-2">
                There are no children on your account yet, so there is nothing
                held about one. The promises above apply from the moment there
                is.
            </p>
        );
    }

    return (
        <ul className="space-y-5">
            {children.map((child) => (
                <li key={child.id}>
                    <ChildRow child={child} />
                </li>
            ))}
        </ul>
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
                toast.success(
                    `Everything we held about ${child.name} is gone.`,
                );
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

    return (
        <Card tone="canvas" className="gap-0">
            <h3 className="type-h3">{child.name}</h3>
            <p className="mt-1 text-ink-2">
                We hold {child.name}&rsquo;s profile — the traits, world details
                and sensitivities you typed — every story made from it, and{" "}
                {child.bookCount === 0
                    ? "no finished books yet"
                    : `${child.bookCount} finished ${child.bookCount === 1 ? "book" : "books"}`}{" "}
                with their illustrations. No photographs: there is nowhere to
                upload one.
            </p>

            {confirming ? (
                <div
                    role="group"
                    aria-labelledby={`${confirmId}-heading`}
                    className="mt-4 rounded-2xl bg-danger-soft p-4"
                >
                    <p
                        id={`${confirmId}-heading`}
                        className="type-h3 text-danger"
                    >
                        Delete everything about {child.name}?
                    </p>
                    <p className="type-small mt-1 text-ink-2">
                        This removes {child.name}&rsquo;s profile, every story
                        and book made for them, and every illustration — from
                        our database and from storage. It happens straight away
                        and <strong>it cannot be undone</strong>. We keep no
                        copy and no backup you could ask us to restore from.
                    </p>

                    <div className="mt-4 space-y-2">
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

                    <div className="mt-4 flex flex-wrap gap-3">
                        <Button
                            variant="danger"
                            disabled={!matches || purge.isPending}
                            onClick={() => purge.mutate({ childId: child.id })}
                        >
                            {purge.isPending
                                ? "Deleting…"
                                : `Delete ${child.name}'s data for good`}
                        </Button>
                        <Button
                            variant="outline"
                            disabled={purge.isPending}
                            onClick={() => {
                                setConfirming(false);
                                setTyped("");
                            }}
                        >
                            Keep {child.name}&rsquo;s data
                        </Button>
                    </div>
                </div>
            ) : (
                <Button
                    variant="danger"
                    className="mt-4 self-start"
                    onClick={() => setConfirming(true)}
                >
                    Delete everything about {child.name}
                </Button>
            )}
        </Card>
    );
}
