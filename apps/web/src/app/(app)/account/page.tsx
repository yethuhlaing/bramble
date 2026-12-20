import { resolveTier, type Tier } from "@bramble/api/tier";

import BillingPanel from "@/components/account/billing-panel";
import DeleteAccount from "@/components/account/delete-account";
import SignOutButton from "@/components/account/sign-out-button";
import { PageHeading, PageShell } from "@/components/chrome/page";
import {
    SettingsRow,
    SettingsSection,
} from "@/components/settings/settings-layout";
import { createCaller, requireSession } from "@/server/session";
import { payments } from "@/services";

export const metadata = {
    title: "Account",
};

/**
 * The account screen (W7): who is signed in, what they paid for, and how to
 * leave. What we hold about each child lives at `/settings`.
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
                title="Account"
                note="Your profile, plan and billing."
            />

            <div className="space-y-10">
                <SettingsSection title="Profile">
                    <SettingsRow
                        label="Email"
                        description={session.user.email}
                        control={<SignOutButton />}
                    />
                </SettingsSection>

                <SettingsSection title="Plan">
                    <BillingPanel tier={tier} />
                </SettingsSection>

                <SettingsSection title="Danger zone" tone="danger">
                    <DeleteAccount
                        email={session.user.email}
                        childCount={childCount}
                        sharedCount={sharedCount}
                        paid={tier === "paid"}
                    />
                </SettingsSection>
            </div>
        </PageShell>
    );
}

/**
 * One read per concern, and neither is allowed to take the screen down with
 * it: a Guardian who cannot reach the database still needs the sign-out
 * button, and a Polar outage already means "free" everywhere else (S12), so
 * it means "free" here too.
 *
 * The child tallies only make the closing confirmation specific, so a failed
 * read falls back to zero and the confirmation simply says less.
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
