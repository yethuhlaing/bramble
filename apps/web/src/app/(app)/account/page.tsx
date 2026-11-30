import { resolveTier, type Tier } from "@bramble/api/tier";
import type { Route } from "next";
import Link from "next/link";

import BillingPanel from "@/components/account/billing-panel";
import DeleteAccount from "@/components/account/delete-account";
import SignOutButton from "@/components/account/sign-out-button";
import { PageHeading, PageShell } from "@/components/chrome/page";
import { createCaller, requireSession } from "@/server/session";
import { payments } from "@/services";

export const metadata = {
    title: "Account",
};

/**
 * The account screen (W7), after the split.
 *
 * It used to carry three unrelated jobs: who you are, what you paid, and
 * everything we hold about your children with the per-child deletion under
 * it. The last of those is not account administration — it is a standing
 * promise about a child's data, and it belongs with the other choices a
 * Guardian makes about how the product behaves. It lives at `/settings` now.
 *
 * What is left here is the account itself: who is signed in, what they paid
 * for, and how to leave. Still the quiet room — no scene, no persuasion. A
 * Guardian comes here to check a receipt or to close the door behind them,
 * and both of those want plain words.
 *
 * It owns no domain logic. The tier comes from S12's `resolveTier`, the
 * billing buttons are the Polar plugin's own endpoints, and closing the
 * account is `account.delete`.
 */
export default async function AccountPage() {
    const session = await requireSession();
    const { tier, childCount, sharedCount } = await loadAccount(session);

    return (
        <PageShell width="prose">
            <PageHeading
                kicker="The quiet room —"
                title="Account"
                note="Who you are, what you paid for, and how to leave."
            />

            <div className="space-y-6">
                <Section title="You">
                    <p className="text-base">
                        Signed in as{" "}
                        <span className="font-display">
                            {session.user.email}
                        </span>
                        .
                    </p>
                    <p className="text-muted-foreground">
                        A child&rsquo;s name, traits and stories are edited on
                        their own profile, under{" "}
                        <Link
                            href={"/children" as Route}
                            className="scratch-underline font-semibold"
                        >
                            your kids
                        </Link>
                        . What we hold about them, and how to delete it, is in{" "}
                        <Link
                            href={"/settings" as Route}
                            className="scratch-underline font-semibold"
                        >
                            settings
                        </Link>
                        .
                    </p>
                    <div className="pt-1">
                        <SignOutButton />
                    </div>
                </Section>

                <Section title="What you’ve unlocked">
                    <BillingPanel tier={tier} />
                </Section>

                <Section title="Leaving">
                    <p className="text-muted-foreground">
                        Closing your account removes you and takes the children
                        only you look after with you — their profiles, stories,
                        books and illustrations, from our database and from
                        storage. Signing out is not this: it just ends the
                        session on this device, and everything is here when you
                        come back.
                    </p>
                    <DeleteAccount
                        email={session.user.email}
                        childCount={childCount}
                        sharedCount={sharedCount}
                        paid={tier === "paid"}
                    />
                </Section>
            </div>
        </PageShell>
    );
}

function Section({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    return (
        <section className="sketch-panel space-y-4 px-5 py-6 md:px-7 md:py-7">
            <h2 className="text-2xl">{title}</h2>
            {children}
        </section>
    );
}

/**
 * One read per concern, and neither is allowed to take the screen down with
 * it: a Guardian who cannot reach the database still needs the sign-out
 * button, and a Polar outage already means "free" everywhere else (S12), so
 * it means "free" here too.
 *
 * The child tallies are only there to make the closing confirmation specific
 * — "all 2 children" rather than "your data" — so a failed read falls back to
 * zero and the confirmation simply says less. It never blocks leaving.
 */
async function loadAccount(
    session: Awaited<ReturnType<typeof requireSession>>,
): Promise<{ tier: Tier; childCount: number; sharedCount: number }> {
    const tier = await resolveTier({ session, payments });

    try {
        const caller = await createCaller(session);
        const summary = await caller.account.summary();
        return {
            tier,
            childCount: summary.childrenDeleted,
            sharedCount: summary.childrenHandedOver,
        };
    } catch {
        return { tier, childCount: 0, sharedCount: 0 };
    }
}
