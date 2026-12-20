"use client";

import { Button } from "@bramble/ui/components/button";
import { Input } from "@bramble/ui/components/input";
import { Label } from "@bramble/ui/components/label";
import { useForm } from "@tanstack/react-form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import z from "zod";

import { authClient } from "@/lib/auth-client";

import AuthShell from "./auth-shell";
import GoogleButton, { AuthDivider } from "./google-button";
import Loader from "./loader";

export default function SignUpForm({
    googleEnabled = false,
}: {
    /** Set by the page from the server's view of the Google credentials. */
    googleEnabled?: boolean;
}) {
    const router = useRouter();
    const { isPending } = authClient.useSession();

    const form = useForm({
        defaultValues: {
            email: "",
            password: "",
            name: "",
        },
        onSubmit: async ({ value }) => {
            await authClient.signUp.email(
                {
                    email: value.email,
                    password: value.password,
                    name: value.name,
                },
                {
                    onSuccess: () => {
                        router.push("/home");
                        toast.success("Your storybook room is ready");
                    },
                    onError: (error) => {
                        toast.error(
                            error.error.message || error.error.statusText,
                        );
                    },
                },
            );
        },
        validators: {
            onSubmit: z.object({
                name: z.string().min(2, "Name must be at least 2 characters"),
                email: z.email("Invalid email address"),
                password: z
                    .string()
                    .min(8, "Password must be at least 8 characters"),
            }),
        },
    });

    if (isPending) {
        return <Loader />;
    }

    return (
        <AuthShell
            title="Make an account"
            subtitle="One account holds every child's library."
            footer={
                <>
                    Already have an account?{" "}
                    <Link
                        href="/login"
                        className="text-ink underline underline-offset-4 hover:text-sage"
                    >
                        Sign in
                    </Link>
                </>
            }
        >
            {googleEnabled ? (
                <div className="mb-4 space-y-4">
                    <GoogleButton label="Sign up with Google" />
                    <AuthDivider />
                </div>
            ) : null}

            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    form.handleSubmit();
                }}
                className="space-y-4"
            >
                <form.Field name="name">
                    {(field) => (
                        <div className="space-y-2">
                            <Label htmlFor={field.name}>Your name</Label>
                            <Input
                                id={field.name}
                                name={field.name}
                                autoComplete="name"
                                value={field.state.value}
                                onBlur={field.handleBlur}
                                onChange={(e) =>
                                    field.handleChange(e.target.value)
                                }
                            />
                            {field.state.meta.errors.map((error) => (
                                <p
                                    key={error?.message}
                                    className="type-small text-danger"
                                >
                                    {error?.message}
                                </p>
                            ))}
                        </div>
                    )}
                </form.Field>

                <form.Field name="email">
                    {(field) => (
                        <div className="space-y-2">
                            <Label htmlFor={field.name}>Email</Label>
                            <Input
                                id={field.name}
                                name={field.name}
                                type="email"
                                autoComplete="email"
                                value={field.state.value}
                                onBlur={field.handleBlur}
                                onChange={(e) =>
                                    field.handleChange(e.target.value)
                                }
                            />
                            {field.state.meta.errors.map((error) => (
                                <p
                                    key={error?.message}
                                    className="type-small text-danger"
                                >
                                    {error?.message}
                                </p>
                            ))}
                        </div>
                    )}
                </form.Field>

                <form.Field name="password">
                    {(field) => (
                        <div className="space-y-2">
                            <Label htmlFor={field.name}>Password</Label>
                            <Input
                                id={field.name}
                                name={field.name}
                                type="password"
                                autoComplete="new-password"
                                value={field.state.value}
                                onBlur={field.handleBlur}
                                onChange={(e) =>
                                    field.handleChange(e.target.value)
                                }
                            />
                            {field.state.meta.errors.map((error) => (
                                <p
                                    key={error?.message}
                                    className="type-small text-danger"
                                >
                                    {error?.message}
                                </p>
                            ))}
                        </div>
                    )}
                </form.Field>

                <form.Subscribe
                    selector={(state) => ({
                        canSubmit: state.canSubmit,
                        isSubmitting: state.isSubmitting,
                    })}
                >
                    {({ canSubmit, isSubmitting }) => (
                        <Button
                            type="submit"
                            size="lg"
                            className="w-full"
                            disabled={!canSubmit || isSubmitting}
                        >
                            {isSubmitting ? "Creating…" : "Create account"}
                        </Button>
                    )}
                </form.Subscribe>
            </form>
        </AuthShell>
    );
}
