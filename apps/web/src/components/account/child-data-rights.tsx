"use client";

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
            <p className="text-muted-foreground">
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
        <div className="sketch-line rounded-2xl bg-card p-5">
            <h3 className="text-xl">{child.name}</h3>
            <p className="mt-1 text-muted-foreground">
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
                    className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4"
                >
                    <p
                        id={`${confirmId}-heading`}
                        className="font-display text-lg text-destructive"
                    >
                        Delete everything about {child.name}?
                    </p>
                    <p className="mt-1 text-sm">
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
                        <button
                            type="button"
                            disabled={!matches || purge.isPending}
                            onClick={() => purge.mutate({ childId: child.id })}
                            className="sketch-btn border-transparent bg-destructive text-white disabled:pointer-events-none disabled:opacity-50"
                        >
                            {purge.isPending
                                ? "Deleting…"
                                : `Delete ${child.name}'s data for good`}
                        </button>
                        <button
                            type="button"
                            disabled={purge.isPending}
                            onClick={() => {
                                setConfirming(false);
                                setTyped("");
                            }}
                            className="sketch-btn bg-card disabled:pointer-events-none disabled:opacity-50"
                        >
                            Keep {child.name}&rsquo;s data
                        </button>
                    </div>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    className="sketch-btn mt-4 border-destructive/30 bg-destructive/10 text-destructive"
                >
                    Delete everything about {child.name}
                </button>
            )}
        </div>
    );
}
