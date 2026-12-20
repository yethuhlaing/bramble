import { Button } from "@bramble/ui/components/button";
import Link from "next/link";

import AuthShell from "@/components/auth-shell";

/**
 * Where Polar's checkout returns (POLAR_SUCCESS_URL). It confirms nothing on
 * its own — the entitlement is read from Polar on the next request (S12) — so
 * its only job is to say the payment landed and hand the Guardian back, to the
 * Home or to the account screen where the unlock now shows.
 */
export default function SuccessPage() {
    return (
        <AuthShell
            title="Thank you — that worked."
            subtitle="The full storybook is unlocked. One payment, nothing recurring."
            footer={
                <Link
                    href="/account"
                    className="text-ink underline underline-offset-4 hover:text-sage"
                >
                    See it on your account
                </Link>
            }
        >
            <Button size="lg" className="w-full" render={<Link href="/home" />}>
                Back to your Home
            </Button>
        </AuthShell>
    );
}
