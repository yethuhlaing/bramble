"use client";

import { Button } from "@bramble/ui/components/button";
import { Input } from "@bramble/ui/components/input";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";

import { useTRPC } from "@/utils/trpc";

/**
 * W2 — the landing page's only interactive element. Submitting swaps the form
 * for an inline success state: no redirect, no confirmation email. A repeat
 * submission of the same address is a success too (the mutation treats a
 * duplicate as a no-op), so a parent never learns they already joined.
 */
export function WaitlistForm() {
    const trpc = useTRPC();
    const join = useMutation(trpc.waitlist.join.mutationOptions());

    const form = useForm({
        defaultValues: { email: "" },
        validators: {
            onSubmit: z.object({
                email: z.email("That doesn't look like an email address"),
            }),
        },
        onSubmit: async ({ value }) => {
            await join.mutateAsync({ email: value.email });
        },
    });

    if (join.isSuccess) {
        return (
            <p
                role="status"
                className="rounded-2xl bg-sage-soft px-5 py-4 text-center text-base text-ink"
            >
                You&rsquo;re on the list. We&rsquo;ll write to you the day
                Pip is ready.
            </p>
        );
    }

    return (
        <form
            noValidate
            onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                form.handleSubmit();
            }}
            className="w-full"
        >
            <form.Field name="email">
                {(field) => (
                    <div className="space-y-2">
                        <div className="flex flex-col gap-2 sm:flex-row">
                            <Input
                                id={field.name}
                                name={field.name}
                                type="email"
                                inputMode="email"
                                autoComplete="email"
                                aria-label="Your email address"
                                placeholder="you@example.com"
                                value={field.state.value}
                                onBlur={field.handleBlur}
                                onChange={(e) =>
                                    field.handleChange(e.target.value)
                                }
                                className="h-12 flex-1 rounded-2xl bg-card text-base"
                            />
                            <form.Subscribe
                                selector={(state) => state.isSubmitting}
                            >
                                {(isSubmitting) => (
                                    <Button
                                        type="submit"
                                        disabled={isSubmitting}
                                        className="h-12 rounded-2xl px-7 text-base"
                                    >
                                        {isSubmitting
                                            ? "Joining…"
                                            : "Join the waitlist"}
                                    </Button>
                                )}
                            </form.Subscribe>
                        </div>
                        {field.state.meta.errors.length > 0 ? (
                            <p className="text-sm text-muted-foreground">
                                {field.state.meta.errors[0]?.message}
                            </p>
                        ) : join.isError ? (
                            <p className="text-sm text-muted-foreground">
                                That didn&rsquo;t go through. Please try again.
                            </p>
                        ) : null}
                    </div>
                )}
            </form.Field>
        </form>
    );
}
