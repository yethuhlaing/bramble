import { resolveTier } from "@bramble/api/tier";

import BuyCredits from "@/components/account/buy-credits";
import {
    Balance,
    History,
    PriceList,
    type Credits,
} from "@/components/account/credit-summary";
import DeleteAccount from "@/components/account/delete-account";
import SignOutButton from "@/components/account/sign-out-button";
import { PageHeading, PageShell } from "@/components/chrome/page";
import {
    SettingsRow,
    SettingsSection,
} from "@/components/settings/settings-layout";
import { createCaller, requireSession } from "@/server/session";
import { db } from "@/services";

export const metadata = {
    title: "Account",
};

/**
 * The account screen (W7, SM13): who is signed in, their Credits — what
 * they have, what things cost, where Credits went and how to buy more —
 * and how to leave. What we hold about each child lives at `/settings`.
 *
 * It owns no domain logic. The Credits are `account.summary`, the prices
 * are the price table's, the buy buttons are the Polar plugin's own
 * endpoints, and closing the account is `account.delete`.
 */
export default async function AccountPage() {
    const session = await requireSession();
    const { credits, paid, childCount, sharedCount } =
        await loadAccount(session);

    return (
        <PageShell width="prose">
            <PageHeading
                title="Account"
                note="Your profile, Credits and billing."
            />

            <div className="space-y-10">
                <SettingsSection title="Profile">
                    <SettingsRow
                        label="Email"
                        description={session.user.email}
                        control={<SignOutButton />}
                    />
                </SettingsSection>

                <SettingsSection
                    title="Credits"
                    description="Everything you make is paid for in Credits."
                >
                    {credits ? (
                        <Balance credits={credits} />
                    ) : (
                        <SettingsRow
                            label="Your balance"
                            description="Your Credits could not be read just now. Try again in a moment."
                        />
                    )}
                    <PriceList />
                </SettingsSection>

                <SettingsSection title="Buy Credits">
                    <BuyCredits subscriber={credits?.subscriber ?? false} />
                </SettingsSection>

                {credits ? (
                    <SettingsSection title="History">
                        <History credits={credits} />
                    </SettingsSection>
                ) : null}

                <SettingsSection title="Danger zone" tone="danger">
                    <DeleteAccount
                        email={session.user.email}
                        childCount={childCount}
                        sharedCount={sharedCount}
                        paid={paid}
                    />
                </SettingsSection>
            </div>
        </PageShell>
    );
}

/**
 * One read, and it is not allowed to take the screen down with it: a
 * Guardian who cannot reach the database still needs the sign-out button.
 * The child tallies only make the closing confirmation specific, so a
 * failed read falls back to zero and the confirmation simply says less.
 */
async function loadAccount(
    session: Awaited<ReturnType<typeof requireSession>>,
): Promise<{
    credits: Credits | null;
    paid: boolean;
    childCount: number;
    sharedCount: number;
}> {
    try {
        const caller = await createCaller(session);
        const [summary, tier] = await Promise.all([
            caller.account.summary(),
            resolveTier({ session, db }),
        ]);
        return {
            credits: summary.credits,
            paid: tier === "paid",
            childCount: summary.childrenDeleted,
            sharedCount: summary.childrenHandedOver,
        };
    } catch {
        return { credits: null, paid: false, childCount: 0, sharedCount: 0 };
    }
}
