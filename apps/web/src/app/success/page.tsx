import { Button } from "@bramble/ui/components/button";
import Link from "next/link";

import AuthShell from "@/components/auth-shell";
import { PurchaseLanding } from "@/components/account/purchase-landing";

/**
 * Where Polar's checkout returns (POLAR_SUCCESS_URL), carrying the
 * checkout's id. The Credits arrive by Polar's own event, which can trail
 * the Guardian back by a moment, so the page waits for that checkout's
 * grant to land in the ledger and says plainly when it has not yet.
 */
export default async function SuccessPage({
    searchParams,
}: {
    searchParams: Promise<{ checkout_id?: string }>;
}) {
    const { checkout_id: checkoutId } = await searchParams;
    return (
        <AuthShell
            title="Thank you — that worked."
            subtitle="Your payment went through."
            footer={
                <Link
                    href="/account"
                    className="text-ink underline underline-offset-4 hover:text-sage"
                >
                    See your Credits on your account
                </Link>
            }
        >
            <div className="space-y-5">
                {checkoutId ? (
                    <PurchaseLanding checkoutId={checkoutId} />
                ) : null}
                <Button
                    size="lg"
                    className="w-full"
                    render={<Link href="/home" />}
                >
                    Back to your Home
                </Button>
            </div>
        </AuthShell>
    );
}
