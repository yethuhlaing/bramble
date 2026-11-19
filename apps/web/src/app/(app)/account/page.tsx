import { resolveTier, type Tier } from "@cartoon/api/tier";
import Link from "next/link";

import BillingPanel from "@/components/account/billing-panel";
import ChildDataRights, {
    type ChildDataSummary,
} from "@/components/account/child-data-rights";
import SignOutButton from "@/components/account/sign-out-button";
import { DATA_PROMISES } from "@/copy";
import { createCaller, requireSession } from "@/server/session";
import { payments } from "@/services";

export const metadata = {
    title: "Account",
};

/**
 * The account screen (W7). The one room in the house allowed to be quiet: no
 * scene, no parallax, no persuasion. A Guardian comes here to check what they
 * paid for, to read what we hold about their child, to delete it, or to leave.
 * Trust and clarity outrank charm, so this screen uses as many plain words as
 * it needs and spends none of them being clever.
 *
 * It owns no domain logic. The tier comes from S12's `resolveTier`, the two
 * billing buttons are the Polar plugin's own endpoints, and deletion is S15's
 * `child.delete`.
 */
export default async function AccountPage() {
    const session = await requireSession();
    const { tier, children } = await loadAccount(session);

    return (
        <main className="mx-auto w-full max-w-2xl px-5 py-10 md:px-8 md:py-16">
            <Link
                href="/home"
                className="font-display text-base text-primary underline underline-offset-4"
            >
                ← Back to your storybook room
            </Link>

            <h1 className="mt-6 text-3xl md:text-4xl">Account</h1>

            <div className="mt-8 space-y-6">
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
                        their own profile, from the Home.
                    </p>
                    <div className="pt-1">
                        <SignOutButton />
                    </div>
                </Section>

                <Section title="What you’ve unlocked">
                    <BillingPanel tier={tier} />
                </Section>

                <Section title="What we hold, and how to be rid of it">
                    <ul className="space-y-3">
                        {[
                            DATA_PROMISES.noPhotos,
                            DATA_PROMISES.noTraining,
                            DATA_PROMISES.oneClickDelete,
                        ].map((promise) => (
                            <li
                                key={promise}
                                className="rounded-2xl bg-sage-soft px-4 py-3 text-base text-ink"
                            >
                                {promise}
                            </li>
                        ))}
                    </ul>

                    <p className="text-muted-foreground">
                        Everything we keep about a child, we keep because you
                        typed it: their name and how to say it, their age band
                        and reading level, pronouns, how they look, the pets and
                        comfort objects and family around them, and the topics
                        you told us to stay away from. From that we make
                        stories, books and illustrations, and we count how many
                        times each book has been read. That is the whole list.
                    </p>
                    <p className="text-muted-foreground">
                        Deletion is per child, and it is complete: the profile
                        and every version of it, every story and book, and every
                        illustration — removed from our database and from
                        storage, with no copy kept.
                    </p>

                    <ChildDataRights children={children} />
                </Section>
            </div>
        </main>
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
        <section className="space-y-4 rounded-3xl border-2 border-ink bg-paper px-5 py-6 shadow-[0_6px_0_0_var(--ink)] md:px-7 md:py-7">
            <h2 className="text-2xl">{title}</h2>
            {children}
        </section>
    );
}

/**
 * One read per concern, and neither is allowed to take the screen down with
 * it: a Guardian who cannot reach the database still needs the sign-out button
 * and the promises, and a Polar outage already means "free" everywhere else
 * (S12), so it means "free" here too.
 */
async function loadAccount(
    session: Awaited<ReturnType<typeof requireSession>>,
): Promise<{ tier: Tier; children: ChildDataSummary[] }> {
    const tier = await resolveTier({ session, payments });

    try {
        const caller = await createCaller(session);
        const rows = await caller.child.list();

        const children = await Promise.all(
            rows.map(async (child) => ({
                id: child.id,
                name: child.name,
                bookCount: (
                    await caller.library.listForChild({ childId: child.id })
                ).length,
            })),
        );

        return { tier, children };
    } catch {
        return { tier, children: [] };
    }
}
