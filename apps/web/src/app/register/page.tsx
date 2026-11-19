"use client";

import { useRouter } from "next/navigation";

import SignUpForm from "@/components/sign-up-form";

/**
 * W2 — `/register` has to work when typed directly, even though nothing on
 * the pre-launch landing page links to it. Sign-in lives at `/login`, which
 * still carries both forms behind its toggle. W3 owns how these two screens
 * look.
 */
export default function RegisterPage() {
    const router = useRouter();

    return <SignUpForm onSwitchToSignIn={() => router.push("/login")} />;
}
