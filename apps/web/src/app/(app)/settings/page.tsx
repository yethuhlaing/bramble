import { PageHeading, PageShell } from "@/components/chrome/page";
import ChildDataRights, {
    type ChildDataSummary,
} from "@/components/settings/child-data-rights";
import HouseholdAvoidPanel from "@/components/settings/household-avoid";
import NotificationChoice from "@/components/settings/notification-choice";
import ReaderTextSizeChoice from "@/components/settings/reader-text-size-choice";
import { SettingsSection } from "@/components/settings/settings-layout";
import { createCaller, requireSession } from "@/server/session";
import { email } from "@/services";

export const metadata = {
    title: "Settings",
};

/**
 * Settings — how the product behaves for this Guardian. `/account` is about
 * the person and their payment; this is about the work and the children's
 * data. Every section is the same row grammar (`SettingsSection`), and the
 * long-form data promises live on the marketing and privacy pages, not here.
 */
export default async function SettingsPage() {
    const session = await requireSession();
    const { preferences, children } = await load(session);

    return (
        <PageShell width="prose">
            <PageHeading
                title="Settings"
                note="Content filters, notifications and your children's data."
            />

            <div className="space-y-10">
                <SettingsSection
                    title="Content filters"
                    description="Applies to every child, on top of their own lists."
                >
                    <HouseholdAvoidPanel
                        initial={{
                            alwaysAvoidTopics: preferences.alwaysAvoidTopics,
                            alwaysAvoidWords: preferences.alwaysAvoidWords,
                        }}
                    />
                </SettingsSection>

                <SettingsSection title="Notifications">
                    <NotificationChoice
                        initial={preferences.notifyStoryReady}
                        deliverable={email.enabled}
                    />
                </SettingsSection>

                <SettingsSection
                    title="Reading"
                    description="Saved on this device."
                >
                    <ReaderTextSizeChoice />
                </SettingsSection>

                <SettingsSection
                    title="Children's data"
                    description="Never used to train AI. No photos, ever. Delete any time."
                >
                    <ChildDataRights children={children} />
                </SettingsSection>
            </div>
        </PageShell>
    );
}

/**
 * Neither read is allowed to take the screen down with it. The preferences
 * have real defaults (nothing avoided, the one email on).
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
