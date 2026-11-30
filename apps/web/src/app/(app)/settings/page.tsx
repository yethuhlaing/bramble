import type { Route } from "next";
import Link from "next/link";

import { PageHeading, PageShell } from "@/components/chrome/page";
import ChildDataRights, {
    type ChildDataSummary,
} from "@/components/settings/child-data-rights";
import HouseholdAvoidPanel from "@/components/settings/household-avoid";
import NotificationChoice from "@/components/settings/notification-choice";
import ReaderTextSizeChoice from "@/components/settings/reader-text-size-choice";
import ThemeChoice from "@/components/settings/theme-choice";
import { DATA_PROMISES } from "@/copy";
import { createCaller, requireSession } from "@/server/session";
import { email } from "@/services";

export const metadata = {
    title: "Settings",
};

/**
 * Settings — the choices a Guardian makes about how the product behaves.
 *
 * Split out of the account screen, which had grown three unrelated jobs. The
 * distinction that decides what lands here is not "advanced versus simple",
 * it is *who the setting is about*: `/account` is about the person and their
 * payment; this is about the work. What we hold about a child and how to
 * delete it is the clearest case — that is a standing promise about data, not
 * account administration, and it was buried under a billing panel.
 *
 * Four sections, in the order they matter: what we will never write, what we
 * will send, how the book looks, and what we hold.
 */
export default async function SettingsPage() {
    const session = await requireSession();
    const { preferences, children } = await load(session);

    return (
        <PageShell width="prose">
            <PageHeading
                kicker="How this works for you —"
                title="Settings"
                note="What we never write, what we send, how it looks, and what we hold."
            />

            <div className="space-y-6">
                <Section
                    title="What we never write"
                    note="Household rules, applied to every child."
                >
                    <HouseholdAvoidPanel
                        initial={{
                            alwaysAvoidTopics: preferences.alwaysAvoidTopics,
                            alwaysAvoidWords: preferences.alwaysAvoidWords,
                        }}
                    />
                </Section>

                <Section title="Email" note="There is one.">
                    <NotificationChoice
                        initial={preferences.notifyStoryReady}
                        deliverable={email.enabled}
                    />
                </Section>

                <Section
                    title="How it looks"
                    note="Kept on this device, not on your account."
                >
                    <div className="space-y-6">
                        <div className="space-y-3">
                            <h3 className="text-lg">Theme</h3>
                            <ThemeChoice />
                        </div>
                        <div className="space-y-3">
                            <h3 className="text-lg">Story text size</h3>
                            <p className="text-muted-foreground text-sm">
                                How big the words are in the book itself —
                                nothing else changes size.
                            </p>
                            <ReaderTextSizeChoice />
                        </div>
                    </div>
                </Section>

                <Section
                    title="What we hold, and how to be rid of it"
                    note="Per child, and complete."
                >
                    <ul className="space-y-3">
                        {[
                            DATA_PROMISES.noPhotos,
                            DATA_PROMISES.noTraining,
                            DATA_PROMISES.oneClickDelete,
                        ].map((promise) => (
                            <li
                                key={promise}
                                className="bg-sage-soft text-ink rounded-2xl px-4 py-3 text-base"
                            >
                                {promise}
                            </li>
                        ))}
                    </ul>

                    <p className="text-muted-foreground">
                        Everything we keep about a child, we keep because you
                        typed it: their name and how to say it, their age band
                        and reading level, pronouns, how they look, the pets and
                        comfort objects and family around them, the words your
                        family uses for things, what you typed about what they
                        are facing, and the topics you told us to stay away
                        from. From that we make stories, books and
                        illustrations, and we count how many times each book has
                        been read. That is the whole list.
                    </p>
                    <p className="text-muted-foreground">
                        Deletion is per child, and it is complete: the profile
                        and every version of it, every story and book, and every
                        illustration — removed from our database and from
                        storage, with no copy kept. To close your whole account
                        instead, that is in{" "}
                        <Link
                            href={"/account" as Route}
                            className="scratch-underline font-semibold"
                        >
                            your account
                        </Link>
                        .
                    </p>

                    <ChildDataRights children={children} />
                </Section>
            </div>
        </PageShell>
    );
}

function Section({
    title,
    note,
    children,
}: {
    title: string;
    note: string;
    children: React.ReactNode;
}) {
    return (
        <section className="sketch-panel space-y-4 px-5 py-6 md:px-7 md:py-7">
            <div>
                <h2 className="text-2xl">{title}</h2>
                <p className="text-muted-foreground mt-0.5 text-sm">{note}</p>
            </div>
            {children}
        </section>
    );
}

/**
 * Neither read is allowed to take the screen down with it. The preferences
 * have real defaults (nothing avoided, the one email on), and a Guardian who
 * cannot reach the database still needs to be able to read the promises —
 * they are the part of this page that is a commitment rather than a control.
 */
async function load(session: Awaited<ReturnType<typeof requireSession>>) {
    const fallback = {
        preferences: {
            alwaysAvoidTopics: [] as string[],
            alwaysAvoidWords: [] as string[],
            notifyStoryReady: true,
        },
        children: [] as ChildDataSummary[],
    };

    try {
        const caller = await createCaller(session);
        const [preferences, rows] = await Promise.all([
            caller.preferences.get(),
            caller.child.list(),
        ]);

        const children = await Promise.all(
            rows.map(async (child) => ({
                id: child.id,
                name: child.name,
                bookCount: (
                    await caller.library.listForChild({ childId: child.id })
                ).length,
            })),
        );

        return { preferences, children };
    } catch {
        return fallback;
    }
}
