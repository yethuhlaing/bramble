import { resolveTier, type Tier } from "@bramble/api/tier";
import { Card } from "@bramble/ui/components/card";
import { Dot, Tag } from "@bramble/ui/components/tag";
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
                kicker="Account"
                title="Account"
                note="Who you are, what you paid for, and how to leave."
            />

            <div className="space-y-6">
                <Section title="You">
                    <p>
                        Signed in as{" "}
                        <span className="font-medium">
                            {session.user.email}
                        </span>
                        .
                    </p>
                    <p className="text-ink-2">
                        A child&rsquo;s name, traits and stories are edited on
                        their own profile, under{" "}
                        <Link
                            href={"/children" as Route}
                            className="font-medium text-ink underline underline-offset-4 hover:text-sage"
                        >
                            your kids
                        </Link>
                        . What we hold about them, and how to delete it, is in{" "}
                        <Link
                            href={"/settings" as Route}
                            className="font-medium text-ink underline underline-offset-4 hover:text-sage"
                        >
                            settings
                        </Link>
                        .
                    </p>
                    <div className="pt-1">
                        <SignOutButton />
                    </div>
                </Section>

                <Section
                    title="What you’ve unlocked"
                    tone="sage"
                    tag={
                        <Tag>
                            <Dot tone={tier === "paid" ? "sage" : "ink"} />
                            {tier === "paid" ? "Full storybook" : "Free"}
                        </Tag>
                    }
                >
                    <BillingPanel tier={tier} />
                </Section>

                <Section title="Leaving">
                    <p className="text-ink-2">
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
    tone = "paper",
    tag,
    children,
}: {
    title: string;
    tone?: "paper" | "sage";
    tag?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <Card tone={tone}>
            <div className="flex items-center justify-between gap-3">
                <h2 className="type-h2">{title}</h2>
                {tag}
            </div>
            {children}
        </Card>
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
