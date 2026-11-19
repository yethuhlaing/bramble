import Link from "next/link";

/**
 * Where Polar's checkout returns (POLAR_SUCCESS_URL). It confirms nothing on
 * its own — the entitlement is read from Polar on the next request (S12) — so
 * its only job is to say the payment landed and hand the Guardian back, to the
 * Home or to the account screen where the unlock now shows.
 */
export default function SuccessPage() {
    return (
        <main className="mx-auto flex min-h-svh max-w-md flex-col justify-center gap-4 px-6 py-16 text-center">
            <h1 className="text-3xl">Thank you — that worked.</h1>
            <p className="text-muted-foreground">
                The full storybook is unlocked. One payment, nothing recurring.
            </p>
            <div className="flex flex-col items-center gap-3 pt-2">
                <Link
                    href="/home"
                    className="rounded-full border-2 border-ink bg-primary px-7 py-3.5 font-semibold text-base text-primary-foreground shadow-[0_6px_0_0_var(--coral)]"
                >
                    Back to your storybook room
                </Link>
                <Link
                    href="/account"
                    className="font-display text-primary underline underline-offset-4"
                >
                    See it on your account
                </Link>
            </div>
        </main>
    );
}
