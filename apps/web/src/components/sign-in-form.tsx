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

export default function SignInForm({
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
        },
        onSubmit: async ({ value }) => {
            await authClient.signIn.email(
                {
                    email: value.email,
                    password: value.password,
                },
                {
                    onSuccess: () => {
                        router.push("/home");
                        toast.success("Welcome back");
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
            title="Welcome back"
            subtitle="Your Library is where you left it."
            footer={
                <>
                    Need an account?{" "}
                    <Link
                        href="/register"
                        className="text-ink underline underline-offset-4 hover:text-sage"
                    >
                        Sign up
                    </Link>
                </>
            }
        >
            {googleEnabled ? (
                <div className="mb-4 space-y-4">
                    <GoogleButton label="Continue with Google" />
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
                                autoComplete="current-password"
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
                            {isSubmitting ? "Signing in…" : "Sign in"}
                        </Button>
                    )}
                </form.Subscribe>
            </form>
        </AuthShell>
    );
}
